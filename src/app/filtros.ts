import { Observable, EMPTY, expand, reduce } from 'rxjs';

export function coincide(texto: string, ...campos: unknown[]) {
  const normal = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const datos = normal(campos.join(' '));
  return normal(texto).trim().split(/\s+/).every(p => datos.includes(p));
}

export function enPeriodo(valor: string, desde: string, hasta: string) {
  const dia = (valor || '').slice(0, 10);
  return (!desde || dia >= desde) && (!hasta || dia <= hasta);
}

export function periodo(desde: string, hasta: string) {
  return (desde ? '&desde=' + desde : '') + (hasta ? '&hasta=' + hasta : '');
}

export function todasLasPaginas(leer: (pagina: number) => Observable<any>) {
  return leer(1).pipe(
    expand((res, i) => i + 1 < Number(res.totalPaginas) ? leer(i + 2) : EMPTY),
    reduce((filas: any[], res) => filas.concat(res.datos ?? res.data ?? res.bitacora ?? res), [] as any[])
  );
}
