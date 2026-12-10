import { Component, input, output } from '@angular/core';

@Component({
  selector: 'rc-confirmacion-accion',
  standalone: true,
  template: `
    <div class="modal-body p-5 text-center">
      <div class="mb-4"><i class="fa-solid fa-triangle-exclamation icono" aria-hidden="true"></i></div>
      <h4 class="fw-bold text-dark mb-3">{{ titulo() }}</h4>
      <p class="alert-message fs-6 mb-4">{{ mensaje() }}</p>
      <div class="d-flex flex-wrap justify-content-center gap-2">
        <button type="button" class="btn btn-light rounded-pill px-4 py-2 fw-bold cancelar"
                autofocus (click)="cancelar.emit()">Cancelar</button>
        <button type="button" class="btn btn-institutional-critical rounded-pill px-4 py-2 fw-bold shadow-sm"
                (click)="confirmar.emit()">Sí, Estoy Seguro</button>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .icono { font-size: 4.5rem; color: #ffc107; }
    .cancelar { font-size: .85rem; }
    @media (max-width: 575.98px), (max-height: 420px) {
      .modal-body { padding: 1.25rem !important; }
    }
  `
})
export class ConfirmacionAccionComponent {
  readonly titulo = input.required<string>();
  readonly mensaje = input.required<string>();
  readonly cancelar = output<void>();
  readonly confirmar = output<void>();
}
