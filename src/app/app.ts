import { HostListener, Component, inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms'; // <--- AQUÍ ESTÁ EL RESCATISTA
import { Router, RouterModule } from '@angular/router';
import { AlertService } from './alert.service';
import { ApiService } from './api.service';
import { ConfirmacionAccionComponent } from './confirmacion-accion';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, ConfirmacionAccionComponent],
  templateUrl: './app.html',
  styleUrls: ['./app.css']
})
export class App implements OnInit, OnDestroy {
  readonly avisoPrivacidadUrl = 'https://d3dac9gdq8t83x.cloudfront.net/media/archivos/ADP_SECRETARIA_GENERAL_INTEGRAL_1_OOG967V.pdf';
  readonly telefonoContacto = '4441009000';
  readonly correoContacto = 'sgg.drc@slp.gob.mx';
  readonly mapaContacto = 'https://maps.google.com/?q=Sim%C3%B3n+Bol%C3%ADvar+965,+Zona+Centro,+San+Luis+Potos%C3%AD,+S.L.P.';

  mostrarSubir = false;
  @HostListener('window:scroll')
  alDesplazar() { this.mostrarSubir = window.scrollY > 320; }
  subir() {
    window.scrollTo({top:0, behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  }

  // Solo conservamos las variables de tu Modal de Alertas Originales
  mostrarAlerta: boolean = false;
  alertaTitulo: string = '';
  alertaMensaje: string = '';
  alertaIcono: string = 'info'; 
  alertaTipo: 'alerta' | 'confirmacion' | 'input' = 'alerta';
  accionConfirmacion: (valor?: string) => void = () => {};
  inputTemporal: string = '';
  inputTipo: 'text' | 'password' = 'text';
  mostrarInputPassword = false;

  private router = inject(Router);
  private alertService = inject(AlertService);
  private cdr = inject(ChangeDetectorRef);
  private api = inject(ApiService);

  // Intervalo para el polling de verificación de sesión remota
  private intervaloSesion: any;
  private readonly INTERVALO_MS = 30000; // 30 segundos

  ngOnInit() {
    // Escuchamos al Mensajero para saber cuándo dibujar una de tus alertas
    this.alertService.alert$.subscribe(alerta => {
      this.alertaTitulo = alerta.titulo;
      this.alertaMensaje = alerta.mensaje;
      this.alertaIcono = alerta.icono;
      this.alertaTipo = alerta.tipo;
      this.accionConfirmacion = alerta.accion || (() => {});
      this.inputTemporal = '';
      this.inputTipo = alerta.inputType === 'password' ? 'password' : 'text';
      this.mostrarInputPassword = false;
      this.mostrarAlerta = true;
      this.cdr.detectChanges();
    });

    // NUEVO: arrancamos el vigilante de sesión remota
    this.iniciarVigilanteDeSesion();
  }

  ngOnDestroy() {
    if (this.intervaloSesion) {
      clearInterval(this.intervaloSesion);
    }
  }

  // Revisa periódicamente si el Super Admin forzó el cierre de esta sesión
  // desde el panel (Registro_Accesos.fecha_logout ya no es null).
  private iniciarVigilanteDeSesion() {
    this.intervaloSesion = setInterval(() => {
      const sessionUser = sessionStorage.getItem('usuarioRC');
      if (!sessionUser) return; // no hay sesión activa, nada que revisar

      const usuario = JSON.parse(sessionUser);
      if (!usuario?.username) return;

      this.api.verificarEstadoSesion(usuario.username).subscribe({
        next: (res: any) => {
          if (!res?.activa) {
            this.forzarCierreLocal();
          }
        },
        // Si el token ya expiró o el backend responde 401/403, también cerramos localmente
        error: (err: any) => {
          if (err.status === 401 || err.status === 403) {
            this.forzarCierreLocal();
          }
        }
      });
    }, this.INTERVALO_MS);
  }

  private forzarCierreLocal() {
    sessionStorage.removeItem('usuarioRC');
    sessionStorage.removeItem('pasoRC');
    if (this.intervaloSesion) {
      clearInterval(this.intervaloSesion);
    }
    this.router.navigate(['/login$&6']).then(() => window.location.reload());
  }

  // Cierra tus alertas originales
  cerrarAlerta() { this.mostrarAlerta = false; }
  
  // Ejecuta la acción de tu confirmación o input original
  ejecutarConfirmacion() { 
    this.mostrarAlerta = false; 
    if (this.alertaTipo === 'input') { this.accionConfirmacion(this.inputTemporal); } 
    else { this.accionConfirmacion(); }
  }

  // El botón global del encabezado
  irABuscarCita() {
    void this.router.navigate(['/buscar'], { onSameUrlNavigation: 'reload' });
  }

  irAAccesoCitas() {
    this.router.navigate(['/login$&6']).then(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // EL BOTÓN DEL LOGO QUE LLEVA A LA PÁGINA PRINCIPAL
  confirmarSalida(e:Event) {
    e.preventDefault();
    const destino=(e.currentTarget as HTMLAnchorElement).href;
    this.alertService.mostrarConfirmacion('¿Salir del portal de citas?',
      'Vas a ir a la página del Registro Civil. Si tienes datos sin guardar, podrías perderlos.',
      () => window.location.assign(destino));
  }
  regresarPaso1() { 
    if (this.router.url === '/') {
      window.location.reload(); 
    } else {
      this.router.navigate(['/']).then(() => window.scrollTo(0, 0));
    }
  }
}
