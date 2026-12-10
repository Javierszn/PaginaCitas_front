import { Component, inject, OnInit, OnDestroy, ChangeDetectorRef, DestroyRef, ElementRef, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterModule } from '@angular/router';
import { ApiService } from '../../api.service';
import { AlertService } from '../../alert.service';
import { formatearDireccionSede } from '../../sede-utils';
import { environment } from '../../../environments/environment';
import { descargarAcuseCita } from '../../acuse-cita';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, startWith, Subscription } from 'rxjs';

declare var grecaptcha: any;

@Component({
  selector: 'app-buscar',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './buscar.html',
  styleUrls: ['./buscar.css']
})
export class BuscarComponent implements OnInit, OnDestroy {
  private widgetIdBuscar: number | null = null;
  private contenedorCaptcha = viewChild<ElementRef<HTMLDivElement>>('captchaBuscar');
  private temporizadorCaptcha?: ReturnType<typeof setTimeout>;
  private consulta?: Subscription;
  private folioPrecargado = '';
  folioBusqueda: string = '';
  citaConsultada: any = null;
  cargandoConsulta: boolean = false;

  private api = inject(ApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private alertService = inject(AlertService);
  private cdr = inject(ChangeDetectorRef);

  ngOnInit() {
    this.router.events.pipe(
      filter(evento => evento instanceof NavigationEnd),
      startWith(null),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => {
      const folio = this.route.snapshot.queryParamMap.get('folio')?.trim().toLowerCase() ?? '';
      this.folioPrecargado = /^[a-f0-9]{8}$/.test(folio) ? folio : '';
      this.prepararConsulta();
    });
  }

  ngOnDestroy() {
    clearTimeout(this.temporizadorCaptcha);
    this.widgetIdBuscar = null;
    this.consulta?.unsubscribe();
  }

  private prepararConsulta() {
    this.consulta?.unsubscribe();
    this.widgetIdBuscar = null;
    this.cargandoConsulta = false;
    this.citaConsultada = null;
    this.folioBusqueda = this.folioPrecargado;
    this.cdr.markForCheck();
    this.renderCaptchaBuscar();
  }

  private renderCaptchaBuscar(intentosRestantes = 60) {
    clearTimeout(this.temporizadorCaptcha);
    this.temporizadorCaptcha = setTimeout(() => {
      if (this.citaConsultada) return;
      const contenedor = this.contenedorCaptcha()?.nativeElement;
      if (contenedor && typeof grecaptcha !== 'undefined' && typeof grecaptcha.render === 'function') {
        // El widget nuevo necesita su propio elemento, aunque Angular reutilice el formulario.
        const montaje = contenedor.ownerDocument.createElement('div');
        contenedor.replaceChildren(montaje);
        const widgetId = grecaptcha.render(montaje, {
          sitekey: environment.recaptchaSiteKey,
          size: contenedor.clientWidth < 304 ? 'compact' : 'normal',
          callback: (token: string) => {
            if (this.widgetIdBuscar === widgetId && this.folioPrecargado) this.consultarConToken(token);
          }
        });
        this.widgetIdBuscar = widgetId;
      } else if (intentosRestantes > 0) {
        this.renderCaptchaBuscar(intentosRestantes - 1);
      }
    }, 250);
  }

  buscarCitaPorFolio() {
    const token = this.widgetIdBuscar === null ? '' : grecaptcha.getResponse(this.widgetIdBuscar);
    if (!token) {
      this.alertService.mostrarAlerta('Seguridad', 'Por favor, complete el reCAPTCHA.', 'warning');
      return;
    }
    this.consultarConToken(token);
  }

  private consultarConToken(token: string) {
    const folio = this.folioBusqueda.trim();
    if (folio.length !== 8 || this.cargandoConsulta) return;

    this.cargandoConsulta = true;
    this.cdr.markForCheck();
    this.consulta = this.api.buscarCita(folio, token).subscribe({
      next: (res: any) => {
        this.cargandoConsulta = false;
        this.widgetIdBuscar = null;
        this.citaConsultada = { ...res, direccion: formatearDireccionSede(res?.direccion) };
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.cargandoConsulta = false;
        if (this.widgetIdBuscar !== null) grecaptcha.reset(this.widgetIdBuscar);
        const mensaje = err.error?.mensaje;
        const sinCita = err.status === 404 && mensaje === 'No se encontró ninguna cita registrada con este folio.';
        this.alertService.mostrarAlerta(sinCita ? 'Folio no encontrado' : 'No se pudo consultar la cita',
          mensaje || (err.status === 429 ? 'Espera un momento y vuelve a intentar.' : 'Intente nuevamente en unos momentos.'), 'warning');
        this.cdr.markForCheck();
      }
    });
  }

  cancelarCita() { 
    this.alertService.mostrarConfirmacion('¿Cancelar cita?', 'La cancelación es definitiva. El horario de esta cita no se podrá recuperar.', () => {
      this.api.cancelarCita(this.citaConsultada.folio).subscribe({ 
        next: (res: any) => { 
          this.alertService.mostrarAlerta('Cita Cancelada', res.mensaje, 'success'); 
          this.citaConsultada.estatus = 'CANCELADA'; 
          this.cdr.detectChanges(); 
        }, 
        error: (err: any) => { 
          this.alertService.mostrarAlerta('Error', err.error?.mensaje || "Error al cancelar", 'error'); 
        } 
      }); 
    }); 
  }

  elegirAtencionPresencial() {
    this.alertService.mostrarConfirmacion(
      'Conservar turno presencial',
      'Se conservará su lugar en la sede indicada durante siete días hábiles. Deberá presentarse con su folio dentro de ese plazo. ¿Desea continuar?',
      () => this.api.elegirAtencionPresencial(this.citaConsultada.folio).subscribe({
        next: (res: any) => {
          this.citaConsultada.estatus = 'PRESENCIAL_PENDIENTE';
          this.citaConsultada.mensajeAtencionPresencial = res.mensaje;
          this.cdr.detectChanges();
          this.alertService.mostrarAlerta('Turno conservado', res.mensaje, 'success');
        },
        error: (err: any) => this.alertService.mostrarAlerta('Error', err.error?.mensaje || 'No se pudo conservar el turno.', 'error')
      })
    );
  }

  prepararReagendar() { 
    // TRUCO SENIOR: Mandamos la cita por "paquetería invisible" al Router principal
    this.router.navigate(['/'], { state: { reagendar: this.citaConsultada } });
  }

  async descargarAcuseOficial() {
    if (!this.citaConsultada) return;
    try {
      await descargarAcuseCita(this.citaConsultada);
    } catch {
      this.alertService.mostrarAlerta('Error', 'No se pudo generar el PDF.', 'error');
    }
  }

  regresarPaso1() { this.router.navigate(['/']); }

  irABuscarCita() {
    if (this.route.snapshot.queryParamMap.has('folio')) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { folio: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    } else {
      this.prepararConsulta();
    }
  }
}
