export const CATEGORIAS_COTIZACION = [
  { valor: 'material', etiqueta: 'Materiales e insumos', subcategorias: [] },
  { valor: 'mano_obra', etiqueta: 'Mano de obra', subcategorias: ['Instalación', 'Mantenimiento', 'Diagnóstico', 'Reparación', 'Retiro'] },
  { valor: 'equipos_herramientas', etiqueta: 'Equipos y herramientas', subcategorias: ['Medición', 'Pruebas', 'Herramientas eléctricas', 'Seguridad'] },
  { valor: 'arriendo_equipo', etiqueta: 'Arriendo de equipos', subcategorias: ['Generador', 'Alza hombre', 'Andamio', 'Herramientas especializadas'] },
  { valor: 'transporte_logistica', etiqueta: 'Transporte y logística', subcategorias: ['Traslado', 'Flete', 'Peajes', 'Estacionamiento'] },
  { valor: 'certificacion_tramites', etiqueta: 'Certificación y trámites', subcategorias: ['TE1 / SEC', 'Inspección', 'Permisos', 'Documentación'] },
  { valor: 'servicios_especializados', etiqueta: 'Servicios especializados', subcategorias: ['Obras civiles', 'Climatización', 'Redes', 'Automatización'] },
  { valor: 'gastos_generales', etiqueta: 'Gastos generales', subcategorias: ['EPP', 'Administración', 'Limpieza', 'Imprevistos'] },
  { valor: 'otro', etiqueta: 'Otro costo', subcategorias: [] },
] as const;

export type CategoriaCotizacion = (typeof CATEGORIAS_COTIZACION)[number]['valor'];

export function etiquetaCategoriaCotizacion(valor: string) {
  return CATEGORIAS_COTIZACION.find((categoria) => categoria.valor === valor)?.etiqueta
    ?? valor.replaceAll('_', ' ');
}

export function subcategoriasDeCotizacion(categoria: string): readonly string[] {
  return CATEGORIAS_COTIZACION.find((item) => item.valor === categoria)?.subcategorias ?? [];
}
