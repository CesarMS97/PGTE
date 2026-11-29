'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { 
  ArrowLeft, 
  Save, 
  CheckCircle2, 
  Zap, 
  ShieldAlert,
  Building2,
  User,
  MapPin,
  ClipboardList,
  Plus,
  Trash2,
  ListChecks,
  GripVertical,
  ImagePlus,
  Camera,
} from 'lucide-react';
import { 
  autoguardarLevantamiento, 
  finalizarLevantamiento, 
  obtenerLevantamientoPorVisita,
  obtenerHallazgosDeVisita,
  crearHallazgoDeVisita,
  eliminarHallazgoDeVisita,
  eliminarEvidenciaHallazgo,
  reordenarHallazgosDeVisita,
  subirEvidenciaHallazgo,
  type EvidenciaLevantamiento,
} from '@/services/levantamientos.service';

interface HallazgoFormulario {
  localId: string;
  id: string;
  texto: string;
  fotos: EvidenciaLevantamiento[];
}

// Serializa la lista para guardarla en el mismo campo `observaciones` sin alterar la base de datos
function serializarHallazgos(lista: HallazgoFormulario[]): string {
  if (lista.length === 0) return '';
  return JSON.stringify(lista.map((hallazgo) => hallazgo.texto));
}

async function optimizarImagen(file: File): Promise<File> {
  if (file.size <= 1_500_000 || typeof createImageBitmap === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.8));
    if (!blob || blob.size >= file.size) return file;
    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.webp`, { type: 'image/webp', lastModified: file.lastModified });
  } catch {
    return file;
  }
}

export default function NuevoLevantamientoPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const visitaId = searchParams.get('visitaId');

  // Estados del formulario correspondientes al esquema Prisma
  const [tipoInstalacion, setTipoInstalacion] = useState('');
  const [tipoEmpalme, setTipoEmpalme] = useState('');
  const [tensionNominalV, setTensionNominalV] = useState('');
  const [potenciaContratadaKw, setPotenciaContratadaKw] = useState('');
  const [puestaTierra, setPuestaTierra] = useState<boolean>(true);
  const [resistenciaTierraOhm, setResistenciaTierraOhm] = useState('');

  // Lista interactiva de observaciones y hallazgos
  const [hallazgos, setHallazgos] = useState<HallazgoFormulario[]>([]);
  const [nuevoHallazgo, setNuevoHallazgo] = useState('');
  const [subiendoEvidencia, setSubiendoEvidencia] = useState(false);
  const [hallazgoSubiendoId, setHallazgoSubiendoId] = useState<string | null>(null);
  const [eliminandoEvidenciaId, setEliminandoEvidenciaId] = useState<string | null>(null);
  const [errorEvidencia, setErrorEvidencia] = useState('');
  const [errorHallazgo, setErrorHallazgo] = useState('');
  const [guardandoHallazgo, setGuardandoHallazgo] = useState(false);
  const [eliminandoHallazgoId, setEliminandoHallazgoId] = useState<string | null>(null);

  // Estados para Drag and Drop HTML5 nativo
  const [indiceArrastrado, setIndiceArrastrado] = useState<number | null>(null);

  // Contexto de la visita (Inmueble, Cliente y Proyecto)
  const [contextoVisita, setContextoVisita] = useState<any>(null);
  const [cargandoContexto, setCargandoContexto] = useState<boolean>(true);

  // Control de estado visual para autoguardado
  const [estadoGuardado, setEstadoGuardado] = useState<'guardado' | 'guardando' | 'cambios_pendientes'>('guardado');
  const [ultimoGuardado, setUltimoGuardado] = useState<string>('');
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const estaCargandoInicial = useRef(true);

  // Cargar datos del borrador previo y del contexto de la visita
  useEffect(() => {
    if (!visitaId) {
      setCargandoContexto(false);
      return;
    }

    async function cargarDatos() {
      try {
        const [res, datosHallazgos] = await Promise.all([
          obtenerLevantamientoPorVisita(visitaId!),
          obtenerHallazgosDeVisita(visitaId!),
        ]);
        setHallazgos(datosHallazgos.success
          ? datosHallazgos.data.map((hallazgo) => ({ localId: hallazgo.id, id: hallazgo.id, texto: hallazgo.texto, fotos: hallazgo.fotos }))
          : []);
        if (!datosHallazgos.success) setErrorHallazgo(datosHallazgos.error || 'No se pudieron cargar los hallazgos.');
        if (res.success) {
          if (res.visita) setContextoVisita(res.visita);
          if (res.data) {
            setTipoInstalacion(res.data.tipo_instalacion || '');
            setTipoEmpalme(res.data.tipo_empalme || '');
            setTensionNominalV(res.data.tension_nominal_v ? res.data.tension_nominal_v.toString() : '');
            setPotenciaContratadaKw(res.data.potencia_contratada_kw ? res.data.potencia_contratada_kw.toString() : '');
            setPuestaTierra(res.data.puesta_tierra ?? true);
            setResistenciaTierraOhm(res.data.resistencia_tierra_ohm ? res.data.resistencia_tierra_ohm.toString() : '');
          }
        }
      } catch (error) {
        console.error('Error cargando el levantamiento:', error);
        setErrorHallazgo('No se pudo cargar el levantamiento. Actualiza la página para volver a intentarlo.');
      } finally {
        setCargandoContexto(false);
        estaCargandoInicial.current = false;
      }
    }

    cargarDatos();
  }, [visitaId]);

  const handleSubirEvidencias = async (hallazgoLocalId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const hallazgo = hallazgos.find((item) => item.localId === hallazgoLocalId);
    if (!visitaId || !hallazgo || !input.files?.length) return;
    const archivos = Array.from(input.files);
    setSubiendoEvidencia(true);
    setHallazgoSubiendoId(hallazgoLocalId);
    setErrorEvidencia('');
    try {
      for (const original of archivos) {
        const archivo = await optimizarImagen(original);
        const formData = new FormData();
        formData.set('archivo', archivo);
        const res = await subirEvidenciaHallazgo(visitaId, hallazgo.id, hallazgo.texto, formData);
        if (!res.success || !res.data) {
          setErrorEvidencia(res.error || `No se pudo subir ${archivo.name}.`);
          break;
        }
        setHallazgos((prev) => prev.map((item) => item.localId === hallazgoLocalId
          ? { ...item, id: res.hallazgoId || item.id, fotos: [...item.fotos, res.data!] }
          : item));
      }
    } catch {
      setErrorEvidencia('Ocurrió un error al subir las imágenes.');
    } finally {
      setSubiendoEvidencia(false);
      setHallazgoSubiendoId(null);
      input.value = '';
    }
  };

  const handleEliminarEvidencia = async (hallazgoLocalId: string, foto: EvidenciaLevantamiento) => {
    const hallazgo = hallazgos.find((item) => item.localId === hallazgoLocalId);
    if (!visitaId || !hallazgo || eliminandoEvidenciaId) return;
    if (!window.confirm('¿Quitar esta imagen? El hallazgo se mantendrá y podrás subir otra evidencia.')) return;

    setEliminandoEvidenciaId(foto.id);
    setErrorEvidencia('');
    const res = await eliminarEvidenciaHallazgo(visitaId, hallazgo.id, foto.id);
    if (res.success) {
      setHallazgos((prev) => prev.map((item) => item.localId === hallazgoLocalId
        ? { ...item, fotos: item.fotos.filter((itemFoto) => itemFoto.id !== foto.id) }
        : item));
    } else {
      setErrorEvidencia(res.error || 'No se pudo quitar la imagen.');
    }
    setEliminandoEvidenciaId(null);
  };

  // Autoguardado con Debounce (Llamada al servicio en segundo plano)
  useEffect(() => {
    if (!visitaId || estaCargandoInicial.current) return;

    setEstadoGuardado('cambios_pendientes');

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(async () => {
      setEstadoGuardado('guardando');

      const res = await autoguardarLevantamiento({
        visitaId,
        tipoInstalacion,
        tipoEmpalme,
        tensionNominalV,
        potenciaContratadaKw,
        puestaTierra,
        resistenciaTierraOhm,
        observaciones: serializarHallazgos(hallazgos),
      });

      if (res.success) {
        setEstadoGuardado('guardado');
        setUltimoGuardado(new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      } else {
        setEstadoGuardado('cambios_pendientes');
      }
    }, 1500);

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [visitaId, tipoInstalacion, tipoEmpalme, tensionNominalV, potenciaContratadaKw, puestaTierra, resistenciaTierraOhm, hallazgos]);

  // Agregar un nuevo ítem a la lista de hallazgos
  const handleAgregarHallazgo = async () => {
    const texto = nuevoHallazgo.trim();
    if (!texto || !visitaId || guardandoHallazgo) return;
    setGuardandoHallazgo(true);
    setErrorHallazgo('');
    const res = await crearHallazgoDeVisita(visitaId, texto);
    if (res.success && res.data) {
      setHallazgos((prev) => [...prev, { localId: res.data!.id, id: res.data!.id, texto: res.data!.texto, fotos: [] }]);
      setNuevoHallazgo('');
    } else {
      setErrorHallazgo(res.error || 'No se pudo guardar el hallazgo.');
    }
    setGuardandoHallazgo(false);
  };

  // Permitir agregar presionando Enter sin enviar el formulario completo
  const handleKeyDownHallazgo = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAgregarHallazgo();
    }
  };

  // Funciones de Arrastrar y Soltar (Drag and Drop)
  const handleDragStart = (index: number) => {
    setIndiceArrastrado(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (indiceArrastrado === null || indiceArrastrado === index) return;

    setHallazgos((prev) => {
      const copia = [...prev];
      const [itemMovido] = copia.splice(indiceArrastrado, 1);
      copia.splice(index, 0, itemMovido);
      return copia;
    });
    setIndiceArrastrado(index);
  };

  const handleDragEnd = () => {
    setIndiceArrastrado(null);
    if (visitaId && hallazgos.length) {
      void reordenarHallazgosDeVisita(visitaId, hallazgos.map((hallazgo) => hallazgo.id)).then((res) => {
        if (!res.success) setErrorHallazgo(res.error || 'No se pudo guardar el nuevo orden.');
      });
    }
  };

  // Eliminar un ítem de la lista
  const handleEliminarHallazgo = async (index: number) => {
    const hallazgo = hallazgos[index];
    if (!hallazgo || !visitaId || eliminandoHallazgoId) return;
    if (hallazgo.fotos.length && !window.confirm('Este hallazgo tiene fotos. ¿Eliminar el hallazgo y todas sus fotos definitivamente?')) return;
    setEliminandoHallazgoId(hallazgo.id);
    setErrorHallazgo('');
    const res = await eliminarHallazgoDeVisita(visitaId, hallazgo.id);
    if (res.success) setHallazgos((prev) => prev.filter((item) => item.id !== hallazgo.id));
    else setErrorHallazgo(res.error || 'No se pudo eliminar el hallazgo.');
    setEliminandoHallazgoId(null);
  };

  // Manejador del botón final
  const handleGuardarDefinitivo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visitaId) {
      alert('Debes tener una visita técnica asociada para guardar el levantamiento.');
      return;
    }

    let listaFinal = hallazgos;
    if (nuevoHallazgo.trim()) {
      const creado = await crearHallazgoDeVisita(visitaId, nuevoHallazgo.trim());
      if (!creado.success || !creado.data) {
        alert(creado.error || 'No se pudo guardar el hallazgo.');
        return;
      }
      listaFinal = [...hallazgos, { localId: creado.data.id, id: creado.data.id, texto: creado.data.texto, fotos: [] }];
      setHallazgos(listaFinal);
      setNuevoHallazgo('');
    }

    const res = await finalizarLevantamiento({
      visitaId,
      tipoInstalacion,
      tipoEmpalme,
      tensionNominalV,
      potenciaContratadaKw,
      puestaTierra,
      resistenciaTierraOhm,
      observaciones: serializarHallazgos(listaFinal),
    });

    if (res.success) {
      router.push('/dashboard/levantamientos');
    } else {
      alert('Ocurrió un error al guardar el levantamiento.');
    }
  };

  const inmueble = contextoVisita?.proyectos?.inmuebles;
  const cliente = inmueble?.clientes;
  const nombreInmueble = inmueble?.nombre_referencia || inmueble?.direccion || 'Propiedad sin nombre';

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      
      {/* Encabezado y barra de autoguardado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200 shadow-sm sticky top-4 z-10">
        <div className="flex items-center gap-3">
          <Link 
            href="/dashboard/levantamientos"
            className="p-2 hover:bg-slate-100 text-slate-600 rounded-lg transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">Formulario de Levantamiento Técnico</h1>
              {visitaId && (
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-600 px-2.5 py-0.5 rounded-full border border-blue-100">
                  Visita activa
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Registra los parámetros reales medidos en terreno.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-slate-50 px-4 py-2 rounded-lg border border-slate-200">
          {estadoGuardado === 'guardando' && (
            <span className="text-xs text-amber-600 font-medium flex items-center gap-1.5 animate-pulse">
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              Guardando borrador...
            </span>
          )}
          {estadoGuardado === 'cambios_pendientes' && (
            <span className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-slate-400"></span>
              Cambios sin guardar
            </span>
          )}
          {estadoGuardado === 'guardado' && (
            <span className="text-xs text-emerald-600 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              Borrador guardado {ultimoGuardado && `(${ultimoGuardado})`}
            </span>
          )}

        </div>
      </div>

      {/* Tarjeta de Contexto: Cliente, Inmueble y Motivo de Visita */}
      {visitaId && (
        <div className="bg-gradient-to-r from-slate-900 to-[#0D2345] text-white p-5 rounded-xl shadow-sm border border-slate-800">
          {cargandoContexto ? (
            <div className="text-xs text-slate-300 animate-pulse py-2">
              Cargando datos del cliente e inmueble...
            </div>
          ) : contextoVisita ? (
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-yellow-400">
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>{contextoVisita.motivo || contextoVisita.proyectos?.titulo || 'Inspección Técnica'}</span>
                </div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-blue-400 shrink-0" />
                  {nombreInmueble}
                </h2>
                <p className="text-xs text-slate-300 flex items-center gap-1.5 pl-7">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  {inmueble?.direccion}{inmueble?.comuna ? `, ${inmueble.comuna}` : ''}
                </p>
              </div>

              <div className="bg-white/10 backdrop-blur-md border border-white/10 rounded-xl px-4 py-3 flex items-center gap-3 shrink-0">
                <div className="w-9 h-9 rounded-full bg-blue-600/50 border border-blue-400/30 flex items-center justify-center text-white font-bold text-sm shrink-0">
                  {cliente?.nombre ? cliente.nombre.charAt(0).toUpperCase() : <User className="w-4 h-4" />}
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-blue-200 block">
                    Cliente / Propietario
                  </span>
                  <span className="text-sm font-bold text-white block">
                    {cliente?.nombre || 'Cliente no asignado'}
                  </span>
                  {cliente?.telefono && (
                    <span className="text-xs text-slate-300 block">Tel: {cliente.telefono}</span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-amber-300">
              No se encontró información asociada a esta visita técnica.
            </div>
          )}
        </div>
      )}

      {/* Formulario de captura */}
      <form onSubmit={handleGuardarDefinitivo} className="space-y-6">
        
        {/* Sección: Parámetros del Empalme y Red */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Zap className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Parámetros Eléctricos Generales</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tipo de Instalación</label>
              <input
                type="text"
                value={tipoInstalacion}
                onChange={(e) => setTipoInstalacion(e.target.value)}
                placeholder="Ej: Domiciliaria, Comercial, Industrial..."
                className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tipo de Empalme</label>
              <select
                value={tipoEmpalme}
                onChange={(e) => setTipoEmpalme(e.target.value)}
                className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">Seleccione tipo de empalme...</option>
                <option value="Monofásico">Monofásico</option>
                <option value="Trifásico">Trifásico</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tensión Nominal (V)</label>
              <input
                type="number"
                step="0.01"
                value={tensionNominalV}
                onChange={(e) => setTensionNominalV(e.target.value)}
                placeholder="Ej: 220 o 380"
                className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Potencia Contratada (kW)</label>
              <input
                type="number"
                step="0.01"
                value={potenciaContratadaKw}
                onChange={(e) => setPotenciaContratadaKw(e.target.value)}
                placeholder="Ej: 15.5"
                className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Resistencia Puesta a Tierra (Ω)</label>
              <input
                type="number"
                step="0.001"
                value={resistenciaTierraOhm}
                onChange={(e) => setResistenciaTierraOhm(e.target.value)}
                placeholder="Ej: 5.2"
                className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">¿Cuenta con Puesta a Tierra?</label>
              <select
                value={puestaTierra ? 'true' : 'false'}
                onChange={(e) => setPuestaTierra(e.target.value === 'true')}
                className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="true">Sí (Operativa)</option>
                <option value="false">No / Deficiente</option>
              </select>
            </div>
          </div>
        </div>

        {/* Sección: Lista Interactiva con Drag and Drop de Observaciones y Hallazgos */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">Observaciones Técnicas y Hallazgos</h2>
                <p className="text-xs text-slate-500">Agrega y arrastra los ítems para reordenarlos según la prioridad para la cotización.</p>
              </div>
            </div>
            <span className="text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-1 rounded-full">
              {hallazgos.length} {hallazgos.length === 1 ? 'ítem' : 'ítems'}
            </span>
          </div>

          {/* Input para agregar nuevo hallazgo */}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={nuevoHallazgo}
              onChange={(e) => setNuevoHallazgo(e.target.value)}
              onKeyDown={handleKeyDownHallazgo}
              disabled={guardandoHallazgo}
              placeholder="Ej: Tablero general sin protector diferencial, requiere cambio de automáticos..."
              className="flex-1 text-sm bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-all"
            />
            <button
              type="button"
              onClick={handleAgregarHallazgo}
              disabled={!nuevoHallazgo.trim() || guardandoHallazgo || !visitaId}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-slate-800 hover:bg-slate-900 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              {guardandoHallazgo ? 'Guardando…' : 'Agregar a la lista'}
            </button>
          </div>
          {errorHallazgo && <p role="alert" className="text-xs text-red-600">{errorHallazgo}</p>}

          {/* Listado con Arrastrar y Soltar (Drag and Drop) */}
          {hallazgos.length === 0 ? (
            <div className="py-8 px-4 text-center bg-slate-50/70 border border-dashed border-slate-200 rounded-xl">
              <ListChecks className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
              <p className="text-xs font-medium text-slate-600">Aún no has agregado hallazgos u observaciones.</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Escribe un punto arriba y presiona Enter o &quot;Agregar a la lista&quot;.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {hallazgos.map((item, idx) => (
                <li
                  key={item.localId}
                  draggable
                  onDragStart={() => handleDragStart(idx)}
                  onDragOver={(e) => handleDragOver(e, idx)}
                  onDragEnd={handleDragEnd}
                  className={`rounded-lg border bg-white transition-all ${
                    indiceArrastrado === idx ? 'opacity-40 border-dashed border-blue-400 bg-blue-50/50' : 'border-slate-200/80 shadow-xs'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 p-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3 text-sm text-slate-800">
                      <div className="shrink-0 cursor-grab touch-none text-slate-400 active:cursor-grabbing">
                        <GripVertical className="w-4 h-4" />
                      </div>
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800">
                        {idx + 1}
                      </span>
                      <span className="truncate leading-relaxed">{item.texto}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleEliminarHallazgo(idx)}
                      disabled={eliminandoHallazgoId === item.id || hallazgoSubiendoId === item.localId}
                      title={item.fotos.length > 0 ? 'Eliminar hallazgo y sus fotos' : 'Eliminar hallazgo'}
                      className="ml-2 shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="space-y-3 border-t border-slate-100 px-3 py-3 sm:px-10">
                    <p className="text-xs text-slate-500">Evidencia de este hallazgo. Las fotos grandes se optimizan antes de subirlas.</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 ${subiendoEvidencia ? 'pointer-events-none opacity-50' : ''}`}>
                        <Camera className="h-4 w-4" /> Tomar foto
                        <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={!visitaId || subiendoEvidencia} onChange={(e) => handleSubirEvidencias(item.localId, e)} className="sr-only" />
                      </label>
                      <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 ${subiendoEvidencia ? 'pointer-events-none opacity-50' : ''}`}>
                        <ImagePlus className="h-4 w-4" /> Subir imagen
                        <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={!visitaId || subiendoEvidencia} onChange={(e) => handleSubirEvidencias(item.localId, e)} className="sr-only" />
                      </label>
                      {hallazgoSubiendoId === item.localId && <span className="text-xs text-slate-500">Optimizando y subiendo…</span>}
                    </div>
                    {errorEvidencia && <p role="alert" className="text-xs text-red-600">{errorEvidencia}</p>}
                    {item.fotos.length > 0 && (
                      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                        {item.fotos.map((foto) => (
                          <li key={foto.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                            <a href={foto.url} target="_blank" rel="noreferrer" aria-label={`Abrir foto ${foto.nombre}`}>
                              <div role="img" aria-label={foto.nombre} className="h-28 w-full bg-cover bg-center" style={{ backgroundImage: `url("${foto.url}")` }} />
                            </a>
                            <div className="flex items-center gap-1 px-2 py-1.5">
                              <p className="min-w-0 flex-1 truncate text-[11px] text-slate-600" title={foto.nombre}>{foto.nombre}</p>
                              <button
                                type="button"
                                onClick={() => handleEliminarEvidencia(item.localId, foto)}
                                disabled={eliminandoEvidenciaId === foto.id || subiendoEvidencia}
                                title="Quitar imagen"
                                aria-label={`Quitar imagen ${foto.nombre}`}
                                className="rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

        </div>

        {/* Botones de Acción */}
        <div className="flex items-center justify-end gap-3 pt-4">
          <Link
            href="/dashboard/levantamientos"
            className="px-5 py-2.5 rounded-lg border border-slate-300 text-slate-700 font-medium text-sm hover:bg-slate-50 transition-colors"
          >
            Guardar y Salir
          </Link>

            <button
            type="submit"
              disabled={subiendoEvidencia}
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm py-2.5 px-6 rounded-lg transition-colors shadow-sm flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            Guardar y Finalizar Levantamiento
          </button>
        </div>

      </form>

    </div>
  );
}
