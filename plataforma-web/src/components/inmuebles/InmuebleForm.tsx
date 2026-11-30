'use client';

import { useState } from 'react';
import { createInmueble, updateInmueble } from '@/services/inmuebles.service';
import type { Prisma } from "@prisma/client";
import Link from 'next/link';
import { obtenerRegionDeComuna, REGIONES_Y_COMUNAS_DE_CHILE } from '@/data/ubicacionesChile';

const MATERIALES_DE_CONSTRUCCION = [
  'Hormigón armado',
  'Albañilería',
  'Madera',
  'Acero',
  'Metalcon',
  'Adobe',
  'Panel prefabricado',
  'Material mixto',
  'Otro',
];

const TIPOS_DE_USO = [
  'Residencial',
  'Comercial',
  'Oficina',
  'Industrial',
  'Bodega',
  'Educacional',
  'Salud',
  'Hotelero',
  'Gastronómico',
  'Público',
  'Deportivo',
  'Religioso',
  'Agrícola',
  'Otro',
];

interface ClienteOption {
  id: string;
  nombre: string;
  email: string | null;
}

interface InmuebleData {
  id: string;
  cliente_id: string;
  nombre_referencia?: string | null;
  tipo_uso?: string | null;
  direccion?: string | null;
  comuna?: string | null;
  region?: string | null;
  material_construccion?: string | null;
  superficie_m2?: Prisma.Decimal | number | string | null;
  antiguedad_anios?: number | null;
  activo?: boolean | null;
  observaciones?: string | null;
}

interface InmuebleFormProps {
  clientes: ClienteOption[];
  inmueble?: InmuebleData | null;
}

export function InmuebleForm({ clientes, inmueble }: InmuebleFormProps) {
  const isEditing = !!inmueble;
  const handleSubmit = isEditing ? updateInmueble.bind(null, inmueble.id) : createInmueble;
  const [region, setRegion] = useState(() => inmueble?.region || obtenerRegionDeComuna(inmueble?.comuna));
  const [comuna, setComuna] = useState(() => inmueble?.comuna || '');
  const comunas = REGIONES_Y_COMUNAS_DE_CHILE.find((item) => item.region === region)?.comunas ?? [];

  return (
    <form action={handleSubmit} className="space-y-6 max-w-3xl bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Cliente Propietario */}
        <div className="md:col-span-2">
          <label htmlFor="cliente_id" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Cliente Propietario <span className="text-red-500">*</span>
          </label>
          <select
            id="cliente_id"
            name="cliente_id"
            required
            defaultValue={inmueble?.cliente_id || ''}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="" disabled>-- Seleccione un cliente --</option>
            {clientes.map((cliente) => (
              <option key={cliente.id} value={cliente.id}>
                {cliente.nombre} {cliente.email ? `(${cliente.email})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Nombre de Referencia */}
        <div>
          <label htmlFor="nombre_referencia" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Nombre de Referencia
          </label>
          <input
            type="text"
            id="nombre_referencia"
            name="nombre_referencia"
            defaultValue={inmueble?.nombre_referencia || ''}
            placeholder="Ej: Sucursal Norte, Casa Matriz"
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Tipo de Uso */}
        <div>
          <label htmlFor="tipo_uso" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Tipo de Uso
          </label>
          <select
            id="tipo_uso"
            name="tipo_uso"
            defaultValue={inmueble?.tipo_uso || 'Residencial'}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            {inmueble?.tipo_uso && !TIPOS_DE_USO.includes(inmueble.tipo_uso) && (
              <option value={inmueble.tipo_uso}>{inmueble.tipo_uso}</option>
            )}
            {TIPOS_DE_USO.map((tipo) => (
              <option key={tipo} value={tipo}>{tipo}</option>
            ))}
          </select>
        </div>

        {/* Dirección */}
        <div className="md:col-span-2">
          <label htmlFor="direccion" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Dirección <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            id="direccion"
            name="direccion"
            required
            defaultValue={inmueble?.direccion || ''}
            placeholder="Ej: Av. Providencia 1234, Depto 502"
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Comuna */}
        <div>
          <label htmlFor="comuna" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Comuna <span className="text-red-500">*</span>
          </label>
          <select
            id="comuna"
            name="comuna"
            required
            value={comuna}
            onChange={(event) => setComuna(event.target.value)}
            disabled={!region}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:cursor-not-allowed disabled:bg-slate-100"
          >
            <option value="" disabled>{region ? '-- Seleccione una comuna --' : '-- Primero seleccione una región --'}</option>
            {comuna && !(comunas as readonly string[]).includes(comuna) && <option value={comuna}>{comuna}</option>}
            {comunas.map((comuna) => <option key={comuna} value={comuna}>{comuna}</option>)}
          </select>
        </div>

        {/* Región */}
        <div>
          <label htmlFor="region" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Región
          </label>
          <select
            id="region"
            name="region"
            value={region}
            onChange={(event) => {
              setRegion(event.target.value);
              setComuna('');
            }}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="">-- Seleccione una región --</option>
            {inmueble?.region && !REGIONES_Y_COMUNAS_DE_CHILE.some((item) => item.region === inmueble.region) && <option value={inmueble.region}>{inmueble.region}</option>}
            {REGIONES_Y_COMUNAS_DE_CHILE.map((item) => <option key={item.region} value={item.region}>{item.region}</option>)}
          </select>
        </div>

        {/* Material de Construcción */}
        <div>
          <label htmlFor="material_construccion" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Material de Construcción
          </label>
          <select
            id="material_construccion"
            name="material_construccion"
            defaultValue={inmueble?.material_construccion || ''}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="">-- Seleccione un material --</option>
            {inmueble?.material_construccion && !MATERIALES_DE_CONSTRUCCION.includes(inmueble.material_construccion) && (
              <option value={inmueble.material_construccion}>{inmueble.material_construccion}</option>
            )}
            {MATERIALES_DE_CONSTRUCCION.map((material) => (
              <option key={material} value={material}>{material}</option>
            ))}
          </select>
        </div>

        {/* Superficie m2 */}
        <div>
          <label htmlFor="superficie_m2" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Superficie (m²)
          </label>
          <input
            type="number"
            step="0.01"
            id="superficie_m2"
            name="superficie_m2"
            defaultValue={inmueble?.superficie_m2?.toString() ?? ""}
            placeholder="Ej: 120.50"
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Antigüedad (Años) */}
        <div>
          <label htmlFor="antiguedad_anios" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Antigüedad (Años)
          </label>
          <input
            type="number"
            id="antiguedad_anios"
            name="antiguedad_anios"
            defaultValue={inmueble?.antiguedad_anios || ''}
            placeholder="Ej: 5"
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Estado Activo (Solo en edición) */}
        {isEditing && (
          <div className="flex items-center space-x-2 pt-2 md:col-span-2">
            <input
              type="checkbox"
              id="activo"
              name="activo"
              defaultChecked={inmueble?.activo ?? true}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <label htmlFor="activo" className="text-sm font-medium text-slate-700">
              Inmueble Activo
            </label>
          </div>
        )}

        {/* Observaciones */}
        <div className="md:col-span-2">
          <label htmlFor="observaciones" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
            Observaciones
          </label>
          <textarea
            id="observaciones"
            name="observaciones"
            rows={3}
            defaultValue={inmueble?.observaciones || ''}
            placeholder="Notas o detalles adicionales..."
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Botones de acción */}
      <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
        <Link
          href="/dashboard/inmuebles"
          className="px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
        >
          Cancelar
        </Link>
        <button
          type="submit"
          className="px-4 py-2 text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-sm transition-all"
        >
          {isEditing ? 'Actualizar Inmueble' : 'Guardar Inmueble'}
        </button>
      </div>
    </form>
  );
}
