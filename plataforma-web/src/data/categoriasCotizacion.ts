export const CATEGORIAS_COTIZACION = [
  { valor: 'material', etiqueta: 'Materiales e insumos' },
  { valor: 'mano_obra', etiqueta: 'Mano de obra' },
  { valor: 'equipos_herramientas', etiqueta: 'Equipos y herramientas' },
  { valor: 'arriendo_equipo', etiqueta: 'Arriendo de equipos' },
  { valor: 'transporte_logistica', etiqueta: 'Transporte y logística' },
  { valor: 'certificacion_tramites', etiqueta: 'Certificación y trámites' },
  { valor: 'servicios_especializados', etiqueta: 'Servicios especializados' },
  { valor: 'gastos_generales', etiqueta: 'Gastos generales' },
  { valor: 'otro', etiqueta: 'Otro costo' },
] as const;

export type CategoriaCotizacion = (typeof CATEGORIAS_COTIZACION)[number]['valor'];

export function etiquetaCategoriaCotizacion(valor: string) {
  return CATEGORIAS_COTIZACION.find((categoria) => categoria.valor === valor)?.etiqueta
    ?? valor.replaceAll('_', ' ');
}
