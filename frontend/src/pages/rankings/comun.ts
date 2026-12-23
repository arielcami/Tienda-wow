// Piezas compartidas por las vistas de PVP Rankings (Duelos, Arenas y Muertes totales).
import { LuCrown, LuMedal } from 'react-icons/lu';

/** % de victorias redondeado; sin partidas no hay porcentaje. */
export function pct(won: number, lost: number) {
  const total = won + lost;
  return total > 0 ? `${Math.round((won * 100) / total)}%` : '—';
}

// Oro, plata y bronce para los tres primeros puestos
export const PODIO = [
  { icon: LuCrown, tono: '#ffd100', titulo: 'Campeón' },
  { icon: LuMedal, tono: '#d9d4c7', titulo: 'Segundo puesto' },
  { icon: LuMedal, tono: '#d08a4a', titulo: 'Tercer puesto' },
];

/** Asesinatos por cada muerte recibida (A/M), con dos decimales. Sin muertes recibidas, vale lo mismo que los asesinatos. */
export function am(kills: number, deaths: number) {
  if (kills + deaths === 0) return '—';
  return (deaths > 0 ? kills / deaths : kills).toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
