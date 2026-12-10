import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export function paginaLocal<T>(registros: T[], solicitada: number, tamano: number) {
  const totalPaginas = Math.max(1, Math.ceil(registros.length / tamano));
  const pagina = Math.min(Math.max(1, solicitada), totalPaginas);
  const inicio = (pagina - 1) * tamano;
  return { pagina, totalPaginas, filas: registros.slice(inicio, inicio + tamano) };
}

@Component({
  selector: 'rc-paginacion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (totalPaginas() > 1) {
      <nav class="mt-4 mb-2" [attr.aria-label]="etiqueta()">
        <ul class="pagination justify-content-center flex-wrap gap-1 mb-0">
          <li class="page-item">
            <button type="button" class="page-link" aria-label="Anterior" [disabled]="pagina() <= 1"
                    (click)="seleccionar(pagina() - 1)">‹</button>
          </li>
          @for (numero of paginasVisibles(); track numero) {
            @if (numero === 'inicio' || numero === 'fin') {
              <li class="d-flex align-items-center px-1" aria-hidden="true">…</li>
            } @else {
              <li class="page-item" [class.active]="numero === pagina()">
                <button type="button" class="page-link" [attr.aria-current]="numero === pagina() ? 'page' : null"
                        (click)="seleccionar(numero)">{{ numero }}</button>
              </li>
            }
          }
          <li class="page-item">
            <button type="button" class="page-link" aria-label="Siguiente" [disabled]="pagina() >= totalPaginas()"
                    (click)="seleccionar(pagina() + 1)">›</button>
          </li>
        </ul>
      </nav>
    }
  `,
  styles: `
    :host { display: block; }
    .pagination {
      --bs-pagination-color: #055a1c;
      --bs-pagination-hover-color: #055a1c;
      --bs-pagination-focus-color: #055a1c;
      --bs-pagination-active-bg: #055a1c;
      --bs-pagination-active-border-color: #055a1c;
    }
    .page-item .page-link {
      min-width: 1.875rem;
      min-height: 2rem;
      margin-inline-start: 0;
      padding: .25rem .4rem;
      text-align: center;
      border-radius: .25rem;
    }
  `
})
export class PaginacionComponent {
  readonly etiqueta = input.required<string>();
  readonly pagina = input.required<number>();
  readonly totalPaginas = input.required<number>();
  readonly cambioPagina = output<number>();

  protected readonly paginasVisibles = computed<(number | 'inicio' | 'fin')[]>(() => {
    const total = this.totalPaginas();
    if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);

    const inicio = Math.max(2, Math.min(this.pagina() - 1, total - 3));
    const fin = inicio + 2;
    const paginas: (number | 'inicio' | 'fin')[] = [1];
    if (inicio > 2) paginas.push('inicio');
    paginas.push(inicio, inicio + 1, fin);
    if (fin < total - 1) paginas.push('fin');
    paginas.push(total);
    return paginas;
  });

  protected seleccionar(pagina: number) {
    if (pagina >= 1 && pagina <= this.totalPaginas() && pagina !== this.pagina()) {
      this.cambioPagina.emit(pagina);
    }
  }
}
