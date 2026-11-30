'use server';

import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { obtenerContextoUsuarioActual } from '@/services/auth.service';
import { filtroClientes, type ContextoTenant } from '@/lib/tenant';
import { createClient } from '@/lib/supabase/server';

const BUCKET_EVIDENCIAS = 'levantamientos';
const MAX_EVIDENCIA_BYTES = 5 * 1024 * 1024;
const TIPOS_EVIDENCIA = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface EvidenciaLevantamiento {
  id: string;
  nombre: string;
  url: string;
  createdAt: string;
}

export interface HallazgoConEvidencias {
  id: string;
  texto: string;
  orden: number;
  fotos: EvidenciaLevantamiento[];
}

function parsearHallazgosGuardados(raw?: string | null): string[] {
  if (!raw?.trim()) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value)) {
      return value.map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object' && 'texto' in item) return String(item.texto).trim();
        return '';
      }).filter(Boolean);
    }
  } catch {
    // Conserva compatibilidad con observaciones antiguas en texto plano.
  }
  return raw.split('\n').map((line) => line.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
}

async function sincronizarObservaciones(tx: Prisma.TransactionClient, levantamientoId: string) {
  const filas = await tx.hallazgos.findMany({
    where: { levantamiento_id: levantamientoId },
    orderBy: [{ orden: 'asc' }, { created_at: 'asc' }],
    select: { descripcion: true },
  });
  await tx.levantamientos.update({
    where: { id: levantamientoId },
    data: { observaciones: filas.length ? JSON.stringify(filas.map((row) => row.descripcion)) : null, updated_at: new Date() },
  });
}

export async function obtenerHallazgosDeVisita(visitaId: string) {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, error: 'No autorizado', data: [] as HallazgoConEvidencias[] };
    if (!(await visitaPermitida(ctx, visitaId))) {
      return { success: false, error: 'Visita técnica no encontrada o sin permisos', data: [] as HallazgoConEvidencias[] };
    }
    const lev = await prisma.levantamientos.findUnique({ where: { visita_id: visitaId }, select: { id: true, observaciones: true } });
    if (!lev) return { success: true, data: [] as HallazgoConEvidencias[] };

    // Migración de compatibilidad: conserva las observaciones antiguas y crea filas una sola vez.
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM public.levantamientos WHERE id = ${lev.id}::uuid FOR UPDATE`;
      const actuales = await tx.hallazgos.findMany({
        where: { levantamiento_id: lev.id },
        orderBy: [{ orden: 'asc' }, { created_at: 'asc' }],
        select: { descripcion: true, orden: true },
      });
      const pendientes = parsearHallazgosGuardados(lev.observaciones);
      const usados = new Map<string, number>();
      for (const row of actuales) usados.set(row.descripcion, (usados.get(row.descripcion) ?? 0) + 1);
      let orden = actuales.reduce((max, row) => Math.max(max, row.orden + 1), 0);
      const porCrear: Array<{ levantamiento_id: string; titulo: string; descripcion: string; orden: number }> = [];
      for (const texto of pendientes) {
        const cantidad = usados.get(texto) ?? 0;
        if (cantidad > 0) {
          usados.set(texto, cantidad - 1);
          continue;
        }
        porCrear.push({ levantamiento_id: lev.id, titulo: texto.slice(0, 200), descripcion: texto, orden: orden++ });
      }
      if (porCrear.length) await tx.hallazgos.createMany({ data: porCrear });
      await sincronizarObservaciones(tx, lev.id);
    });

    const registros = await prisma.hallazgos.findMany({
      where: { levantamiento_id: lev.id },
      orderBy: [{ orden: 'asc' }, { created_at: 'asc' }],
      select: { id: true, descripcion: true, orden: true, fotografias: { orderBy: { created_at: 'asc' }, select: { id: true, nombre_archivo: true, ruta_storage: true, created_at: true } } },
    });
    const supabase = await createClient();
    const data = await Promise.all(registros.map(async (hallazgo) => {
      const fotos = await Promise.all(hallazgo.fotografias.map(async (foto) => {
        const { data: signed, error } = await supabase.storage.from(BUCKET_EVIDENCIAS).createSignedUrl(foto.ruta_storage, 60 * 60);
        if (error) throw error;
        return { id: foto.id, nombre: foto.nombre_archivo, url: signed.signedUrl, createdAt: foto.created_at.toISOString() };
      }));
      return { id: hallazgo.id, texto: hallazgo.descripcion, orden: hallazgo.orden, fotos };
    }));
    return { success: true, data };
  } catch (error) {
    console.error('Error cargando hallazgos:', error);
    return { success: false, error: 'Error al cargar los hallazgos.', data: [] as HallazgoConEvidencias[] };
  }
}

export async function crearHallazgoDeVisita(visitaId: string, texto: string) {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, error: 'No autorizado' };
    if (!(await visitaPermitida(ctx, visitaId))) return { success: false, error: 'Visita técnica no encontrada o sin permisos' };
    const descripcion = texto.trim();
    if (!descripcion) return { success: false, error: 'Escribe el hallazgo antes de agregarlo.' };
    const lev = await prisma.levantamientos.upsert({ where: { visita_id: visitaId }, update: {}, create: { visita_id: visitaId }, select: { id: true } });
    const resultado = await prisma.$transaction(async (tx) => {
      const ultimo = await tx.hallazgos.findFirst({ where: { levantamiento_id: lev.id }, orderBy: { orden: 'desc' }, select: { orden: true } });
      const orden = (ultimo?.orden ?? -1) + 1;
      const row = await tx.hallazgos.create({ data: { levantamiento_id: lev.id, titulo: descripcion.slice(0, 200), descripcion, orden }, select: { id: true } });
      await sincronizarObservaciones(tx, lev.id);
      return row;
    });
    const hallazgo = await prisma.hallazgos.findUnique({ where: { id: resultado.id }, select: { orden: true } });
    return { success: true, data: { id: resultado.id, texto: descripcion, orden: hallazgo?.orden ?? 0, fotos: [] as EvidenciaLevantamiento[] } };
  } catch (error) {
    console.error('Error creando hallazgo:', error);
    return { success: false, error: 'No se pudo guardar el hallazgo.' };
  }
}

export async function eliminarHallazgoDeVisita(visitaId: string, hallazgoId: string) {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, error: 'No autorizado' };
    if (!(await visitaPermitida(ctx, visitaId))) return { success: false, error: 'Visita técnica no encontrada o sin permisos' };
    const hallazgo = await prisma.hallazgos.findFirst({
      where: { id: hallazgoId, levantamientos: { visita_id: visitaId } },
      select: { id: true, fotografias: { select: { id: true, ruta_storage: true } }, levantamiento_id: true },
    });
    if (!hallazgo) return { success: false, error: 'Hallazgo no encontrado.' };
    if (hallazgo.fotografias.length) {
      const supabase = await createClient();
      const { error } = await supabase.storage.from(BUCKET_EVIDENCIAS).remove(hallazgo.fotografias.map((foto) => foto.ruta_storage));
      if (error) return { success: false, error: 'No se pudieron eliminar las fotos del almacenamiento.' };
    }
    await prisma.$transaction(async (tx) => {
      await tx.hallazgos.delete({ where: { id: hallazgo.id } });
      await sincronizarObservaciones(tx, hallazgo.levantamiento_id);
    });
    return { success: true };
  } catch (error) {
    console.error('Error eliminando hallazgo:', error);
    return { success: false, error: 'No se pudo eliminar el hallazgo y sus fotos.' };
  }
}

export async function eliminarEvidenciaHallazgo(visitaId: string, hallazgoId: string, fotoId: string) {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, error: 'No autorizado' };
    if (!(await visitaPermitida(ctx, visitaId))) {
      return { success: false, error: 'Visita técnica no encontrada o sin permisos' };
    }

    const foto = await prisma.hallazgo_fotografias.findFirst({
      where: {
        id: fotoId,
        hallazgo_id: hallazgoId,
        hallazgos: { levantamientos: { visita_id: visitaId } },
      },
      select: { id: true, ruta_storage: true },
    });
    if (!foto) return { success: false, error: 'La imagen no existe o no pertenece a este hallazgo.' };

    const supabase = await createClient();
    const { error: storageError } = await supabase.storage
      .from(BUCKET_EVIDENCIAS)
      .remove([foto.ruta_storage]);
    if (storageError) return { success: false, error: 'No se pudo eliminar la imagen del almacenamiento.' };

    await prisma.hallazgo_fotografias.delete({ where: { id: foto.id } });
    return { success: true };
  } catch (error) {
    console.error('Error eliminando evidencia del hallazgo:', error);
    return { success: false, error: 'No se pudo eliminar la imagen.' };
  }
}

export async function reordenarHallazgosDeVisita(visitaId: string, ids: string[]) {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, error: 'No autorizado' };
    if (!(await visitaPermitida(ctx, visitaId))) return { success: false, error: 'Visita técnica no encontrada o sin permisos' };
    const lev = await prisma.levantamientos.findUnique({ where: { visita_id: visitaId }, select: { id: true } });
    if (!lev) return { success: false, error: 'Levantamiento no encontrado.' };
    const existentes = await prisma.hallazgos.findMany({ where: { levantamiento_id: lev.id }, select: { id: true } });
    if (ids.length !== existentes.length || new Set(ids).size !== ids.length || ids.some((id) => !existentes.some((row) => row.id === id))) {
      return { success: false, error: 'El orden de hallazgos no coincide con la visita.' };
    }
    await prisma.$transaction(async (tx) => {
      for (const [orden, id] of ids.entries()) await tx.hallazgos.update({ where: { id }, data: { orden } });
      await sincronizarObservaciones(tx, lev.id);
    });
    return { success: true };
  } catch (error) {
    console.error('Error reordenando hallazgos:', error);
    return { success: false, error: 'No se pudo guardar el orden de hallazgos.' };
  }
}

export async function subirEvidenciaHallazgo(visitaId: string, hallazgoId: string | null, texto: string, formData: FormData) {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, error: 'No autorizado' };
    if (!(await visitaPermitida(ctx, visitaId))) {
      return { success: false, error: 'Visita técnica no encontrada o sin permisos' };
    }
    const file = formData.get('archivo');
    if (!(file instanceof File) || file.size === 0) return { success: false, error: 'Selecciona una imagen para subir.' };
    if (!TIPOS_EVIDENCIA.has(file.type) || file.size > MAX_EVIDENCIA_BYTES) {
      return { success: false, error: 'Usa una imagen JPG, PNG o WebP de hasta 5 MB.' };
    }
    const lev = await prisma.levantamientos.upsert({ where: { visita_id: visitaId }, update: {}, create: { visita_id: visitaId }, select: { id: true } });
    const textoLimpio = texto.trim();
    if (!hallazgoId && !textoLimpio) return { success: false, error: 'El hallazgo no tiene descripción.' };
    const hallazgo = hallazgoId
      ? await prisma.hallazgos.findFirst({ where: { id: hallazgoId, levantamiento_id: lev.id }, select: { id: true } })
      : await prisma.hallazgos.findFirst({ where: { levantamiento_id: lev.id, descripcion: textoLimpio }, select: { id: true } });
    if (hallazgoId && !hallazgo) return { success: false, error: 'El hallazgo ya no existe en esta visita.' };
    const esHallazgoNuevo = !hallazgo;
    const hallazgoRealId = hallazgo?.id ?? randomUUID();
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) return { success: false, error: 'Sesión no válida' };
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    const ruta = `${authData.user.id}/${visitaId}/${hallazgoRealId}/${randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage.from(BUCKET_EVIDENCIAS).upload(ruta, file, { contentType: file.type, upsert: false });
    if (uploadError) {
      console.error('Error subiendo evidencia a Storage:', uploadError);
      return { success: false, error: 'No se pudo subir la imagen. Revisa los permisos del bucket.' };
    }
    try {
      const { data: signed, error } = await supabase.storage.from(BUCKET_EVIDENCIAS).createSignedUrl(ruta, 60 * 60);
      if (error) throw error;
      const foto = await prisma.$transaction(async (tx) => {
        if (esHallazgoNuevo) {
          await tx.hallazgos.create({
            data: { id: hallazgoRealId, levantamiento_id: lev.id, titulo: textoLimpio.slice(0, 200), descripcion: textoLimpio },
          });
        }
        return tx.hallazgo_fotografias.create({
          data: { hallazgo_id: hallazgoRealId, nombre_archivo: file.name.slice(0, 255), ruta_storage: ruta, tipo_mime: file.type, tamano_bytes: file.size },
          select: { id: true, nombre_archivo: true, created_at: true },
        });
      });
      return { success: true, hallazgoId: hallazgoRealId, data: { id: foto.id, nombre: foto.nombre_archivo, url: signed.signedUrl, createdAt: foto.created_at.toISOString() } };
    } catch (error) {
      await supabase.storage.from(BUCKET_EVIDENCIAS).remove([ruta]);
      throw error;
    }
  } catch (error) {
    console.error('Error guardando evidencia del hallazgo:', error);
    return { success: false, error: 'Error al guardar la evidencia fotográfica.' };
  }
}

export interface GuardarLevantamientoInput {
  visitaId: string;
  tipoInstalacion?: string;
  tipoEmpalme?: string;
  tensionNominalV?: string | number;
  potenciaContratadaKw?: string | number;
  puestaTierra?: boolean;
  resistenciaTierraOhm?: string | number;
  observaciones?: string;
}

function parseDecimalValue(val?: string | number): number | null {
  if (val === undefined || val === null || val === '') return null;
  const parsed = typeof val === 'number' ? val : parseFloat(val.toString().replace(',', '.'));
  return isNaN(parsed) ? null : parsed;
}

function sanitizeData(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'bigint') return obj.toString();
  if (typeof obj === 'object' && typeof obj.toNumber === 'function') {
    return obj.toNumber();
  }
  if (obj instanceof Date) {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeData(item));
  }
  if (typeof obj === 'object') {
    const clone: any = {};
    for (const key of Object.keys(obj)) {
      clone[key] = sanitizeData(obj[key]);
    }
    return clone;
  }
  return obj;
}

// La visita debe pertenecer a tu empresa / a ti
async function visitaPermitida(ctx: ContextoTenant, visitaId: string) {
  const visita = await prisma.visitas_tecnicas.findFirst({
    where: {
      id: visitaId,
      proyectos: { inmuebles: { clientes: filtroClientes(ctx) } },
    },
    select: { id: true },
  });
  return !!visita;
}

export async function autoguardarLevantamiento(data: GuardarLevantamientoInput) {
  try {
    if (!data.visitaId) {
      return { success: false, error: 'Falta el ID de la visita técnica' };
    }

    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, error: 'No autorizado' };

    if (!(await visitaPermitida(ctx, data.visitaId))) {
      return { success: false, error: 'Visita técnica no encontrada o sin permisos' };
    }

    const tension = parseDecimalValue(data.tensionNominalV);
    const potencia = parseDecimalValue(data.potenciaContratadaKw);
    const resistencia = parseDecimalValue(data.resistenciaTierraOhm);

    const levantamiento = await prisma.levantamientos.upsert({
      where: {
        visita_id: data.visitaId,
      },
      update: {
        tipo_instalacion: data.tipoInstalacion || null,
        tipo_empalme: data.tipoEmpalme || null,
        tension_nominal_v: tension,
        potencia_contratada_kw: potencia,
        puesta_tierra: data.puestaTierra ?? null,
        resistencia_tierra_ohm: resistencia,
        observaciones: data.observaciones || null,
        updated_at: new Date(),
      },
      create: {
        visita_id: data.visitaId,
        tipo_instalacion: data.tipoInstalacion || null,
        tipo_empalme: data.tipoEmpalme || null,
        tension_nominal_v: tension,
        potencia_contratada_kw: potencia,
        puesta_tierra: data.puestaTierra ?? null,
        resistencia_tierra_ohm: resistencia,
        observaciones: data.observaciones || null,
      },
    });

    return { success: true, data: sanitizeData(levantamiento) };
  } catch (error) {
    console.error('Error en autoguardarLevantamiento:', error);
    return { success: false, error: 'Error al autoguardar el borrador' };
  }
}

export async function obtenerLevantamientoPorVisita(visitaId: string) {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, error: 'No autorizado' };

    // Buscamos la visita con su contexto (proyecto -> inmueble -> cliente) y su levantamiento si ya existe
    const visita = await prisma.visitas_tecnicas.findFirst({
      where: {
        id: visitaId,
        proyectos: { inmuebles: { clientes: filtroClientes(ctx) } },
      },
      relationLoadStrategy: 'join',
      select: {
        id: true,
        motivo: true,
        fecha_programada: true,
        estado: true,
        proyectos: {
          select: {
            id: true,
            titulo: true,
            inmuebles: {
              select: {
                id: true,
                nombre_referencia: true,
                direccion: true,
                comuna: true,
                clientes: {
                  select: {
                    id: true,
                    nombre: true,
                    telefono: true,
                  },
                },
              },
            },
          },
        },
        levantamientos: true,
      },
    });

    if (!visita) {
      return { success: false, error: 'Visita técnica no encontrada o sin permisos' };
    }

    return {
      success: true,
      data: sanitizeData(visita.levantamientos),
      visita: sanitizeData({
        id: visita.id,
        motivo: visita.motivo,
        fecha_programada: visita.fecha_programada,
        estado: visita.estado,
        proyectos: visita.proyectos,
      }),
    };
  } catch (error) {
    console.error('Error al obtener levantamiento:', error);
    return { success: false, error: 'Error al cargar el levantamiento' };
  }
}

export async function finalizarLevantamiento(data: GuardarLevantamientoInput) {
  try {
    // autoguardar ya valida la sesión y la pertenencia de la visita
    const res = await autoguardarLevantamiento(data);
    if (!res.success || !res.data) return res;

    await prisma.visitas_tecnicas.update({
      where: { id: data.visitaId },
      data: { estado: 'completada' },
    });

    await prisma.proyectos.updateMany({
      where: {
        visitas_tecnicas: { some: { id: data.visitaId } },
        estado: { in: ['solicitado', 'visita_programada', 'en_proceso'] },
      },
      data: { estado: 'levantamiento_realizado', updated_at: new Date() },
    });

    revalidatePath('/dashboard/levantamientos');
    revalidatePath('/dashboard');
    return { success: true, data: res.data };
  } catch (error) {
    console.error('Error en finalizarLevantamiento:', error);
    return { success: false, error: 'Error al finalizar el levantamiento' };
  }
}

export async function obtenerVisitasDelDia() {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, data: [] };

    const hoyInicio = new Date();
    hoyInicio.setHours(0, 0, 0, 0);

    const hoyFin = new Date();
    hoyFin.setHours(23, 59, 59, 999);

    const visitas = await prisma.visitas_tecnicas.findMany({
      where: {
        tecnico_id: ctx.perfilId,
        estado: { not: 'completada' },
        fecha_programada: {
          gte: hoyInicio,
          lte: hoyFin,
        },
      },
      relationLoadStrategy: 'join',
      select: {
        id: true,
        fecha_programada: true,
        estado: true,
        motivo: true,
        observaciones: true,
        proyectos: {
          select: {
            id: true,
            titulo: true,
            tipo_trabajo: true,
            inmuebles: {
              select: {
                id: true,
                direccion: true,
                comuna: true,
                nombre_referencia: true,
                clientes: {
                  select: {
                    id: true,
                    nombre: true,
                    telefono: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return { success: true, data: sanitizeData(visitas) };
  } catch (error) {
    console.error('Error al obtener visitas del día:', error);
    return { success: false, data: [] };
  }
}

export async function obtenerClientesFiltro() {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, data: [] };

    const clientes = await prisma.clientes.findMany({
      where: { activo: true, ...filtroClientes(ctx) },
      select: {
        id: true,
        nombre: true,
        rut: true,
      },
      orderBy: { nombre: 'asc' },
    });

    return { success: true, data: sanitizeData(clientes) };
  } catch (error) {
    console.error('Error al obtener clientes:', error);
    return { success: false, data: [] };
  }
}

export async function obtenerInmueblesPorCliente(clienteId: string) {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, data: [] };

    const inmuebles = await prisma.inmuebles.findMany({
      where: {
        cliente_id: clienteId,
        activo: true,
        clientes: filtroClientes(ctx),
      },
      select: {
        id: true,
        direccion: true,
        comuna: true,
        nombre_referencia: true,
      },
      orderBy: { direccion: 'asc' },
    });

    return { success: true, data: sanitizeData(inmuebles) };
  } catch (error) {
    console.error('Error al obtener inmuebles:', error);
    return { success: false, data: [] };
  }
}

export async function obtenerVisitasPorInmueble(inmuebleId: string) {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, data: [] };

    // Una sola consulta (antes eran dos en serie: proyectos y luego visitas)
    const visitas = await prisma.visitas_tecnicas.findMany({
      where: {
        proyectos: {
          inmueble_id: inmuebleId,
          inmuebles: { clientes: filtroClientes(ctx) },
        },
      },
      select: {
        id: true,
        fecha_programada: true,
        estado: true,
        motivo: true,
      },
      orderBy: { fecha_programada: 'desc' },
    });

    return { success: true, data: sanitizeData(visitas) };
  } catch (error) {
    console.error('Error al obtener visitas por inmueble:', error);
    return { success: false, data: [] };
  }
}

export async function obtenerHistorialLevantamientos() {
  try {
    const ctx = await obtenerContextoUsuarioActual();
    if (!ctx) return { success: false, data: [] };

    const levantamientos = await prisma.levantamientos.findMany({
      where: {
        visitas_tecnicas: {
          tecnico_id: ctx.perfilId,
        },
      },
      relationLoadStrategy: 'join',
      select: {
        id: true,
        visita_id: true,
        tipo_instalacion: true,
        tipo_empalme: true,
        tension_nominal_v: true,
        potencia_contratada_kw: true,
        updated_at: true,
        visitas_tecnicas: {
          select: {
            id: true,
            fecha_programada: true,
            estado: true,
            proyectos: {
              select: {
                id: true,
                titulo: true,
                inmuebles: {
                  select: {
                    id: true,
                    direccion: true,
                    nombre_referencia: true,
                    clientes: {
                      select: {
                        id: true,
                        nombre: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { updated_at: 'desc' },
    });

    return { success: true, data: sanitizeData(levantamientos) };
  } catch (error) {
    console.error('Error al obtener historial de levantamientos:', error);
    return { success: false, data: [] };
  }
}

// Una sola llamada desde el navegador: las 3 consultas corren en paralelo en el servidor
export async function obtenerDatosInicialesLevantamientos() {
  const [visitas, clientes, historial] = await Promise.all([
    obtenerVisitasDelDia(),
    obtenerClientesFiltro(),
    obtenerHistorialLevantamientos(),
  ]);

  return {
    visitasDelDia: visitas.data as any[],
    clientes: clientes.data as any[],
    historial: historial.data as any[],
  };
}
