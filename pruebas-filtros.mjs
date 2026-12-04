import test from 'node:test';
import assert from 'node:assert/strict';
import {firstValueFrom, of, throwError} from 'rxjs';
import {coincide, enPeriodo, periodo, todasLasPaginas} from './src/app/filtros.ts';

test('Busca nombres compuestos sin distinguir acentos ni espacios repetidos', () => {
  assert(coincide('jose   lopez', 'María José Pérez López'));
  assert(!coincide('jose ruiz', 'María José Pérez López'));
});
test('Incluye ambos extremos y permite dejar una fecha abierta', () => {
  assert(enPeriodo('2026-12-31T23:59:59','2026-12-31','2026-12-31'));
  assert(!enPeriodo('2027-01-01','','2026-12-31'));
  assert.equal(periodo('2026-12-01',''),'&desde=2026-12-01');
});
test('El reporte reúne todas las páginas y falla si falta alguna', async () => {
  const pagina = p => of({totalPaginas:3,datos:[p]});
  assert.deepEqual(await firstValueFrom(todasLasPaginas(pagina)),[1,2,3]);
  await assert.rejects(firstValueFrom(todasLasPaginas(p => p===2 ? throwError(()=>new Error('interrumpido')) : pagina(p))));
});
