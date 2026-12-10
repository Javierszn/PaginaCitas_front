import { Component, inject, signal } from '@angular/core';
import { AlertService } from './alert.service';

@Component({
  selector: 'button[rc-actualizar-panel]',
  standalone: true,
  host: { '[disabled]': 'actualizando()', '(click)': 'confirmar()' },
  template: `
    <i class="fa-solid fa-rotate me-2" aria-hidden="true"></i>{{ actualizando() ? 'Actualizando…' : 'Limpiar caché' }}
  `
})
export class ActualizarPanelComponent {
  private alertas = inject(AlertService);
  protected actualizando = signal(false);

  protected confirmar() {
    this.alertas.mostrarConfirmacion('¿Actualizar este panel?',
      'Se limpiarán los archivos temporales del portal y se recargará la página. Tu sesión se conservará.',
      () => void this.actualizar());
  }

  private async actualizar() {
    this.actualizando.set(true);
    await Promise.allSettled([
      window.caches?.keys().then(claves => Promise.allSettled(claves.map(clave => window.caches.delete(clave)))),
      navigator.serviceWorker?.getRegistrations().then(registros => Promise.allSettled(
        registros.filter(registro => window.location.href.startsWith(registro.scope)).map(registro => registro.unregister())))
    ]);

    for (const clave of ['pasoRC', 'usuarioRC']) {
      try { window.localStorage.removeItem(clave); } catch { /* El almacenamiento puede estar deshabilitado. */ }
    }
    try { window.sessionStorage.removeItem('pasoRC'); } catch { /* La recarga sigue disponible. */ }
    const url = new URL(window.location.href);
    url.searchParams.set('_actualizar', Date.now().toString());
    window.location.replace(url);
  }
}
