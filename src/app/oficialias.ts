import { Component, DestroyRef, OnInit, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AlertService } from './alert.service';
import { ApiService, DatosOficialia, HorarioOficialia, Oficialia } from './api.service';
import { paginaLocal, PaginacionComponent } from './paginacion';

@Component({
  selector: 'rc-oficialias',
  imports: [FormsModule, PaginacionComponent],
  templateUrl: './oficialias.html',
  styleUrl: './oficialias.css'
})
export class OficialiasComponent implements OnInit {
  readonly cambio = output<void>();
  private readonly api = inject(ApiService);
  private readonly alertas = inject(AlertService);
  private readonly destruir = inject(DestroyRef);

  protected readonly nombresDias = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  protected readonly lista = signal<Oficialia[]>([]);
  protected readonly pagina = signal(1);
  protected readonly vista = computed(() => paginaLocal(this.lista(), this.pagina(), 5));
  protected readonly cargando = signal(false);
  protected readonly falloCarga = signal(false);
  protected readonly guardando = signal(false);
  protected readonly errorFormulario = signal('');
  protected readonly sedeEnRevision = signal<number | null>(null);
  protected edicion: number | null = null;
  protected datos = this.datosIniciales();
  protected dias = this.diasEditables();

  ngOnInit() { this.cargar(); }

  protected cargar() {
    this.cargando.set(true);
    this.falloCarga.set(false);
    this.api.getOficialias().pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: sedes => {
        this.lista.set(sedes);
        this.pagina.set(this.vista().pagina);
        this.cargando.set(false);
      },
      error: () => {
        this.falloCarga.set(true);
        this.cargando.set(false);
      }
    });
  }

  protected abrirFormulario(dialogo: HTMLDialogElement, sede?: Oficialia) {
    this.edicion = sede?.idSede ?? null;
    this.errorFormulario.set('');
    this.datos = sede
      ? { ...sede, nombre: sede.esOficinaEnlace ? sede.nombre.replace(/^Oficina Enlace\s+/i, '') : sede.nombre }
      : this.datosIniciales();
    this.dias = this.diasEditables(sede?.horarios);
    dialogo.showModal();
  }

  protected guardar(dialogo: HTMLDialogElement) {
    if (this.guardando()) return;
    this.errorFormulario.set('');
    const { nombre, municipio, direccion, telefono, esOficinaEnlace } = this.datos;
    const horarios = this.dias.filter(dia => dia.abierto).map(({ diaSemana, horaApertura, horaCierre }) => ({
      diaSemana, horaApertura, horaCierre
    }));
    if (!nombre.trim() || !municipio.trim() || !direccion.trim()) {
      this.errorFormulario.set('Captura el nombre, el municipio y el domicilio.');
      return;
    }
    if (!horarios.length || horarios.some(hora => !hora.horaApertura || !hora.horaCierre || hora.horaApertura >= hora.horaCierre)) {
      this.errorFormulario.set('Activa al menos un día y revisa que la hora de cierre sea posterior a la de apertura.');
      return;
    }

    const datos = { nombre: nombre.trim(), municipio: municipio.trim(), direccion: direccion.trim(),
      telefono: telefono.trim(), esOficinaEnlace, horarios: horarios.map(hora => ({
        ...hora, horaApertura: hora.horaApertura + ':00', horaCierre: hora.horaCierre + ':00'
      })) };
    const creacion = this.edicion === null;
    this.guardando.set(true);
    const solicitud = this.edicion === null ? this.api.crearOficialia(datos) : this.api.editarOficialia(this.edicion, datos);
    solicitud.pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: sede => {
        this.guardando.set(false);
        dialogo.close();
        this.lista.update(lista => creacion ? [...lista, sede] : lista.map(fila => fila.idSede === sede.idSede ? sede : fila));
        if (creacion) this.pagina.set(Math.ceil(this.lista().length / 5));
        this.cambio.emit();
        this.alertas.mostrarAlerta(creacion ? 'Oficialía creada' : 'Oficialía actualizada',
          creacion ? 'Puedes abrir fechas y cupos en Configuración de Trámites y Tiempos.' : sede.nombre, 'success');
      },
      error: error => {
        this.errorFormulario.set(error.error?.mensaje ?? 'No se pudo guardar la oficialía. Revisa los datos e inténtalo de nuevo.');
        this.guardando.set(false);
      }
    });
  }

  protected confirmarEstado(sede: Oficialia) {
    if (this.sedeEnRevision() !== null) return;
    if (!sede.activa) {
      this.alertas.mostrarConfirmacion('¿Habilitar oficialía?',
        `${sede.nombre} volverá al portal ciudadano con sus horarios y cupos configurados.`, () => this.cambiarEstado(sede));
      return;
    }

    this.sedeEnRevision.set(sede.idSede);
    this.api.impactoOficialia(sede.idSede).pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: impacto => {
        this.sedeEnRevision.set(null);
        const citas = impacto.citasFuturas === 1 ? '1 cita activa futura' : `${impacto.citasFuturas} citas activas futuras`;
        const usuarios = impacto.usuariosAsignados === 1 ? '1 usuario asignado' : `${impacto.usuariosAsignados} usuarios asignados`;
        this.alertas.mostrarConfirmacion('¿Deshabilitar oficialía?',
          `${sede.nombre} tiene ${citas} y ${usuarios}. Las citas y las asignaciones se conservan. La sede dejará de recibir citas nuevas y reprogramaciones.`,
          () => this.cambiarEstado(sede));
      },
      error: error => {
        this.sedeEnRevision.set(null);
        this.alertas.mostrarAlerta('No se pudo revisar la oficialía', error.error?.mensaje ?? 'Inténtalo de nuevo.', 'error');
      }
    });
  }

  private cambiarEstado(sede: Oficialia) {
    this.sedeEnRevision.set(sede.idSede);
    const activa = !sede.activa;
    this.api.estadoOficialia(sede.idSede, activa).pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: () => {
        this.sedeEnRevision.set(null);
        this.lista.update(lista => lista.map(fila => fila.idSede === sede.idSede ? { ...fila, activa } : fila));
        this.cambio.emit();
        this.alertas.mostrarAlerta(activa ? 'Oficialía habilitada' : 'Oficialía deshabilitada', sede.nombre, 'success');
      },
      error: error => {
        this.sedeEnRevision.set(null);
        this.alertas.mostrarAlerta('No se pudo cambiar el estado', error.error?.mensaje ?? 'Inténtalo de nuevo.', 'error');
      }
    });
  }

  protected cerrarConEscape(evento: Event) {
    if (this.guardando()) evento.preventDefault();
  }

  private datosIniciales(): DatosOficialia {
    return { nombre: '', municipio: '', direccion: '', telefono: '', esOficinaEnlace: true, horarios: [] };
  }

  private diasEditables(horarios?: HorarioOficialia[]) {
    return this.nombresDias.slice(1).map((_, indice) => {
      const diaSemana = indice + 1;
      const horario = horarios?.find(h => h.diaSemana === diaSemana);
      return {
        diaSemana,
        abierto: horarios ? Boolean(horario) : diaSemana <= 5,
        horaApertura: horario?.horaApertura.slice(0, 5) ?? '08:00',
        horaCierre: horario?.horaCierre.slice(0, 5) ?? '15:00'
      };
    });
  }
}

