import { Component, inject, OnInit, OnDestroy, ChangeDetectorRef, HostListener, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ApiService, AvisoPortal, HorarioAgenda } from '../../api.service';
import { AlertService } from '../../alert.service';
import { ConfirmacionAccionComponent } from '../../confirmacion-accion';
import { normalizarEnlaceAviso } from '../../enlace-aviso';
import { ID_OTROS_ESTADOS, ordenarSedesParaMostrar, formatearDireccionSede } from '../../sede-utils';
import { DatosAcuse, descargarAcuseCita } from '../../acuse-cita';
import { environment } from '../../../environments/environment';
import { finalize, map, retry, Subscription, throwError, timer } from 'rxjs';
declare var grecaptcha: any;

const INTERVALO_AVISOS = 5000;

@Component({
  selector: 'app-agendar',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, ConfirmacionAccionComponent],
  templateUrl: './agendar.html',
  styleUrls: ['./agendar.css']
})
export class AgendarComponent implements OnInit, OnDestroy {
  pasoActual: number = 1;
  sedes: any[] = [];
  categorias: any[] = [];
  categoriaExpandida: number | null = null;
  sedeSeleccionada: any = null;
  tramiteSeleccionado: any = null;
  soloTramitesForaneos = false;
  get esOtrosEstados(): boolean { return this.tramiteSeleccionado?.esForaneo === true; }
  
  mesActual: Date = new Date();
  diasMes: any[] = [];
  diasSemana = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  diasBloqueados: string[] = [];
  private consultaCalendario?: Subscription;
  private consultaFechasExtra?: Subscription;
  protected fechasExtra = new Set<string>();
  private ultimoRefrescoExtra = 0;
  fechaInicioAgenda: string = '';
  fechaFinAgenda: string = '';

  widgetIdAgendar: number | null = null;

  fechaSeleccionada: string = '';
  horaSeleccionada: string = '';
  horariosDisponibles: HorarioAgenda[] = [];
  idCupoExtraSeleccionado: number | null = null;
  indiceHorarioSeleccionado = -1;
  cargandoTramites = false;
  private consultaTramites?: Subscription;
  cargandoHorarios: boolean = false; 
  segundosReserva: number = 0;
  private venceReservaHorario = 0;
  private intervaloReserva: ReturnType<typeof setInterval> | null = null;
  folioExito: string = '';
  citaConsultada: DatosAcuse | null = null;

  modoReagendar: boolean = false;
  folioReagendar: string = '';
  procesandoCita: boolean = false; 

  @ViewChild('dialogoAvisos', { static: true }) private dialogoAvisos!: ElementRef<HTMLDialogElement>;
  @ViewChild('dialogoEnlaceAviso', { static: true }) private dialogoEnlaceAviso!: ElementRef<HTMLDialogElement>;
  @ViewChild('imagenAviso') private set imagenAviso(ref: ElementRef<HTMLImageElement> | undefined) {
    this.imagenAvisoActual = ref?.nativeElement;
    const imagen = this.imagenAvisoActual;
    if (!imagen) return;
    queueMicrotask(() => {
      if (imagen !== this.imagenAvisoActual) return;
      if (imagen.complete) this.medirImagenAviso(imagen);
      else imagen.decode?.().then(() => this.medirImagenAviso(imagen), () => this.medirImagenAviso(imagen));
    });
  }
  private imagenAvisoActual?: HTMLImageElement;
  avisos: AvisoPortal[] = [];
  indiceAviso = 0;
  avisoVertical = false;
  imagenAvisoCargada = false;
  imagenNoDisponible = false;
  private relojAvisos?: ReturnType<typeof setTimeout>;
  private venceAviso = 0;
  private tiempoAvisoRestante = INTERVALO_AVISOS;
  private cursorSobreAvisos = false;
  private tocandoVisorAvisos = false;
  private consultaAvisos?: Subscription;
  private destinoAviso: string | null = null;

  municipiosRegistro: string[] = [];
  ladaSeleccionada = '52';
  ladasPaises = [
    { pais: 'México', codigo: '52' }, { pais: 'Estados Unidos', codigo: '1' }, { pais: 'Canadá', codigo: '1' },
    { pais: 'Argentina', codigo: '54' }, { pais: 'Bolivia', codigo: '591' }, { pais: 'Brasil', codigo: '55' },
    { pais: 'Chile', codigo: '56' }, { pais: 'Colombia', codigo: '57' }, { pais: 'Costa Rica', codigo: '506' },
    { pais: 'Cuba', codigo: '53' }, { pais: 'Ecuador', codigo: '593' }, { pais: 'El Salvador', codigo: '503' },
    { pais: 'Guatemala', codigo: '502' }, { pais: 'Honduras', codigo: '504' }, { pais: 'Nicaragua', codigo: '505' },
    { pais: 'Panamá', codigo: '507' }, { pais: 'Paraguay', codigo: '595' }, { pais: 'Perú', codigo: '51' },
    { pais: 'Puerto Rico', codigo: '1' }, { pais: 'República Dominicana', codigo: '1' }, { pais: 'Uruguay', codigo: '598' },
    { pais: 'Venezuela', codigo: '58' }, { pais: 'España', codigo: '34' }, { pais: 'Reino Unido', codigo: '44' },
    { pais: 'Francia', codigo: '33' }, { pais: 'Alemania', codigo: '49' }, { pais: 'Italia', codigo: '39' },
    { pais: 'Portugal', codigo: '351' }, { pais: 'Países Bajos', codigo: '31' }, { pais: 'Bélgica', codigo: '32' },
    { pais: 'Suiza', codigo: '41' }, { pais: 'Suecia', codigo: '46' }, { pais: 'Noruega', codigo: '47' },
    { pais: 'Dinamarca', codigo: '45' }, { pais: 'Irlanda', codigo: '353' }, { pais: 'Polonia', codigo: '48' },
    { pais: 'Rusia', codigo: '7' }, { pais: 'Turquía', codigo: '90' }, { pais: 'Israel', codigo: '972' },
    { pais: 'Arabia Saudita', codigo: '966' }, { pais: 'Emiratos Árabes Unidos', codigo: '971' }, { pais: 'India', codigo: '91' },
    { pais: 'China', codigo: '86' }, { pais: 'Japón', codigo: '81' }, { pais: 'Corea del Sur', codigo: '82' },
    { pais: 'Filipinas', codigo: '63' }, { pais: 'Australia', codigo: '61' }, { pais: 'Nueva Zelanda', codigo: '64' },
    { pais: 'Sudáfrica', codigo: '27' }, { pais: 'Egipto', codigo: '20' }, { pais: 'Marruecos', codigo: '212' }
  ];
  estadosRepublica: string[] = [ 'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua', 'Ciudad de México (CDMX)', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato', 'Guerrero', 'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla', 'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas', 'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas' ];
  todosLosMunicipiosSLP: string[] = [ 'Ahualulco', 'Alaquines', 'Aquismón', 'Armadillo de los Infante', 'Axtla de Terrazas', 'Cárdenas', 'Catorce', 'Cedral', 'Cerritos', 'Cerro de San Pedro', 'Charcas', 'Ciudad del Maíz', 'Ciudad Fernández', 'Ciudad Valles', 'Coxcatlán', 'Ébano', 'El Naranjo', 'Guadalcázar', 'Huehuetlán', 'Lagunillas', 'Matehuala', 'Matlapa', 'Mexquitic de Carmona', 'Moctezuma', 'Rayón', 'Rioverde', 'Salinas', 'San Antonio', 'San Ciro de Acosta', 'San Luis Potosí', 'San Martín Chalchicuautla', 'San Nicolás Tolentino', 'San Vicente Tancuayalab', 'Santa Catarina', 'Santa María del Río', 'Santo Domingo', 'Soledad de Graciano Sánchez', 'Tamasopo', 'Tamazunchale', 'Tampacán', 'Tampamolón Corona', 'Tamuín', 'Tancanhuitz', 'Tanlajás', 'Tanquián de Escobedo', 'Tierra Nueva', 'Vanegas', 'Venado', 'Villa de Arista', 'Villa de Arriaga', 'Villa de Guadalupe', 'Villa de la Paz', 'Villa de Ramos', 'Villa de Reyes', 'Villa Hidalgo', 'Villa Juárez', 'Xilitla', 'Zaragoza', 'Villa de Pozos (Municipio 59)' ].sort();

  ciudadano = { nombre: '', curp: '', correo: '', telefono: '', municipioRegistro: '', estadoRegistro: '' };
  curpValida: boolean = true;
  mostrarMensajesAyuda: boolean = false;
  correoTocado: boolean = false;

  private api = inject(ApiService);
  private router = inject(Router);
  readonly asistida = inject(ActivatedRoute).snapshot.routeConfig?.path === 'admin/agendar';
  private alertService = inject(AlertService);
  private cdr = inject(ChangeDetectorRef);

  ngOnInit() {
    this.cargarSedes();

    if (history.state && history.state.reagendar) {
      const cita = history.state.reagendar;
      this.modoReagendar = true;
      this.folioReagendar = cita.folio;
      this.sedeSeleccionada = { idSede: cita.idSede, nombre: cita.sede };
      this.tramiteSeleccionado = { fechaInicioPermitida: cita.fechaInicioPermitida, fechaFinPermitida: cita.fechaFinPermitida, limiteDiarioSede: cita.limiteDiarioSede, idTramite: cita.idTramite, nombreTramite: cita.tramite, costo: cita.costo, cuotaAdicional: cita.cuotaAdicional, requisitos: cita.requisitos };
      this.cargarReglasCalendario();
      this.ciudadano.nombre = cita.ciudadano;
      this.ciudadano.curp = cita.curp;
      this.pasoActual = 4;
      this.iniciarCuentaRegresiva();
      setTimeout(() => this.renderCaptchaAgendar(), 200);
      history.replaceState({}, ''); 
    } else {
      history.replaceState({ paso: 1 }, '', '');
      this.cargarAvisoGlobal();
    }
  }

  ngOnDestroy() {
    this.detenerCarrusel();
    this.imagenAvisoActual = undefined;
    this.consultaAvisos?.unsubscribe();
    this.consultaTramites?.unsubscribe();
    this.consultaCalendario?.unsubscribe();
    this.consultaFechasExtra?.unsubscribe();
    clearInterval(this.refrescoHorario);
    this.consultaHorarios?.unsubscribe();
    this.detenerCuentaRegresiva();
  }

  @HostListener('window:popstate', ['$event'])
  onPopState(event: any) {
    if (event.state && event.state.paso) { this.pasoActual = event.state.paso; } else { this.pasoActual = 1; }
    if (this.pasoActual !== 1) {
      this.consultaAvisos?.unsubscribe();
      if (this.dialogoAvisos.nativeElement.open) this.cerrarAvisoGlobal();
    }
    if (this.pasoActual !== 4) this.detenerCuentaRegresiva();
    else this.iniciarCuentaRegresiva();
    if (this.pasoActual === 2 && this.sedeSeleccionada && this.categorias.length === 0 && !this.cargandoTramites) this.cargarTramites();
    if (this.pasoActual === 4) { this.generarCalendario(); this.cargarFechasExtra(); this.renderCaptchaAgendar(); }
    this.cdr.detectChanges();
  }


  abrirAlerta(titulo: string, mensaje: string, icono: string = 'info') { this.alertService.mostrarAlerta(titulo, mensaje, icono); }
  abrirConfirmacion(titulo: string, mensaje: string, accion: () => void) { this.alertService.mostrarConfirmacion(titulo, mensaje, accion); }

  cargarReglasCalendario() {
    const id = this.tramiteSeleccionado?.idTramite;
    const idSede = this.sedeSeleccionada?.idSede;
    this.consultaCalendario?.unsubscribe();
    if (!idSede) return;
    this.consultaCalendario = this.api.getReglasCalendario(id, idSede).subscribe({
      next: (res: any) => {
        if (id !== this.tramiteSeleccionado?.idTramite || idSede !== this.sedeSeleccionada?.idSede) return;
        if (this.tramiteSeleccionado && res.tramite) Object.assign(this.tramiteSeleccionado, res.tramite);
        this.diasBloqueados = (res.diasInhabiles || []).map((d: any) => d.fecha.split('T')[0]);
        this.fechaInicioAgenda = res.rango?.fechaInicio ? String(res.rango.fechaInicio).split('T')[0] : '';
        this.fechaFinAgenda = res.rango?.fechaFin ? String(res.rango.fechaFin).split('T')[0] : '';
        if (this.pasoActual === 4 && this.fechaSeleccionada && (this.diasBloqueados.includes(this.fechaSeleccionada) ||
            ((!this.asistida || this.modoReagendar) && this.tramiteSeleccionado?.limiteDiarioSede === 0))) {
          this.consultaHorarios?.unsubscribe();
          this.fechaSeleccionada = this.horaSeleccionada = '';
          this.idCupoExtraSeleccionado = null;
          this.indiceHorarioSeleccionado = -1;
          this.horariosDisponibles = [];
          this.cargandoHorarios = false;
        }
        this.generarCalendario();
        this.cdr.detectChanges();
      },
      error: () => { /* La siguiente actualización volverá a consultar las reglas. */ }
    });
  }
  soloNumeros(event: any) { const charCode = (event.which) ? event.which : event.keyCode; if (charCode < 48 || charCode > 57) { event.preventDefault(); } }
  normalizarTelefonoLocal() { this.ciudadano.telefono = (this.ciudadano.telefono || '').replace(/\D/g, '').slice(0, 10); }
  obtenerTelefonoCompleto() { return `${this.ladaSeleccionada}${(this.ciudadano.telefono || '').replace(/\D/g, '')}`; }
  correoTieneFormatoValido(): boolean {
    const correo = (this.ciudadano.correo || '').trim();
    if (this.asistida && !correo) return true;
    return correo.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo);
  }
  soloLetras(event: KeyboardEvent) {
    if (event.key.length === 1 && !/^[\p{L}\p{M} ]$/u.test(event.key)) event.preventDefault();
  }

  validarFormatoCURP(valor: string) {
    this.ciudadano.curp = valor.toUpperCase();
    this.curpValida = !this.ciudadano.curp || /^[A-Z]{4}\d{6}[HM][A-Z]{2}[B-DF-HJ-NP-TV-Z]{3}[A-Z0-9]\d$/.test(this.ciudadano.curp);
  }

  compactarEspaciosNombre() {
    this.ciudadano.nombre = this.ciudadano.nombre.replace(/[\u200B\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
  }

  validarPasoDatos() {
    this.compactarEspaciosNombre();
    this.mostrarMensajesAyuda = true;
    this.correoTocado = true;
    if (!this.sedeSeleccionada || !this.tramiteSeleccionado || !this.ciudadano.municipioRegistro.trim() ||
        (this.esOtrosEstados && !this.ciudadano.estadoRegistro) || !this.correoTieneFormatoValido()) return;

    const tieneCurp = this.ciudadano.curp && this.ciudadano.curp.length === 18 && this.curpValida;
    const tieneNombre = this.ciudadano.nombre && this.ciudadano.nombre.trim().length > 0;
    if (!tieneCurp && !tieneNombre) {
      this.abrirAlerta('Faltan Datos', 'Debe ingresar al menos su CURP o su Nombre Completo para continuar.', 'warning');
      return;
    }
    if (this.ciudadano.curp && this.ciudadano.curp.length > 0 && !this.curpValida) {
      this.abrirAlerta('CURP Inválida', 'La CURP ingresada no tiene un formato válido.', 'warning');
      return;
    }

    const telefonoLocal = (this.ciudadano.telefono || '').replace(/\D/g, '');
    const telefonoCompleto = this.obtenerTelefonoCompleto();
    if (telefonoLocal.length !== 10 || telefonoCompleto.length > 15) {
      this.abrirAlerta('Teléfono Inválido', 'Captura los 10 dígitos del teléfono.', 'warning');
      return;
    }
    this.irAPaso4();
  }

  cerradas = new Set<number>();
  abierta(id:number){return this.asistida ? !this.cerradas.has(id) : this.categoriaExpandida===id;}
  alternar(id:number){if(!this.asistida)this.toggleCategoria(id);else if(!this.cerradas.delete(id))this.cerradas.add(id);}
  terminar(){if(this.asistida)this.router.navigate(['/admin/dashboard'],{replaceUrl:true});else this.regresarPaso1();}
  seleccionarAviso(indice: number) {
    if (!this.avisos[indice]) return;
    if (indice !== this.indiceAviso) {
      this.indiceAviso = indice;
      this.imagenAvisoActual = undefined;
      this.imagenNoDisponible = false;
      this.imagenAvisoCargada = false;
      this.avisoVertical = false;
      this.dialogoAvisos.nativeElement.querySelector('.aviso-visor')?.scrollTo(0, 0);
      this.cdr.markForCheck();
    }
    this.reiniciarCarrusel();
  }

  desplazarAviso(direccion: number) {
    const total = this.avisos.length;
    if (total < 2) return;
    this.seleccionarAviso((this.indiceAviso + direccion + total) % total);
  }

  navegarAvisos(evento: KeyboardEvent) {
    if (this.avisos.length < 2 || !['ArrowLeft', 'ArrowRight'].includes(evento.key)) return;
    evento.preventDefault();
    this.desplazarAviso(evento.key === 'ArrowLeft' ? -1 : 1);
  }

  medirImagenAviso(imagen: HTMLImageElement, fallo = false) {
    if (imagen !== this.imagenAvisoActual || this.imagenAvisoCargada || this.imagenNoDisponible ||
        !this.dialogoAvisos.nativeElement.open || (!fallo && !imagen.complete)) return;

    this.imagenAvisoCargada = !fallo && imagen.naturalWidth > 0;
    this.imagenNoDisponible = !this.imagenAvisoCargada;
    this.avisoVertical = this.imagenAvisoCargada && imagen.naturalHeight > imagen.naturalWidth;
    this.cdr.markForCheck();
    this.actualizarCarrusel();
  }

  actualizarCursorAvisos(evento: PointerEvent, dentro: boolean) {
    if (evento.pointerType !== 'mouse') return;
    this.cursorSobreAvisos = dentro;
    this.actualizarCarrusel();
  }

  actualizarToqueAvisos(tocando: boolean) {
    this.tocandoVisorAvisos = tocando;
    this.actualizarCarrusel();
  }

  @HostListener('document:visibilitychange')
  actualizarCarrusel() {
    const pausado = !this.dialogoAvisos?.nativeElement.open || this.avisos.length < 2 ||
      this.dialogoEnlaceAviso?.nativeElement.open ||
      (!this.imagenAvisoCargada && !this.imagenNoDisponible) ||
      document.hidden || this.cursorSobreAvisos || this.tocandoVisorAvisos ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (pausado) {
      if (this.relojAvisos !== undefined) {
        this.tiempoAvisoRestante = Math.max(0, this.venceAviso - Date.now());
        this.detenerCarrusel();
      }
      return;
    }

    if (this.relojAvisos !== undefined) return;
    this.venceAviso = Date.now() + this.tiempoAvisoRestante;
    this.relojAvisos = setTimeout(() => {
      this.relojAvisos = undefined;
      this.desplazarAviso(1);
    }, this.tiempoAvisoRestante);
  }

  private reiniciarCarrusel() {
    this.detenerCarrusel();
    this.tiempoAvisoRestante = INTERVALO_AVISOS;
    this.actualizarCarrusel();
  }

  detenerCarrusel() {
    clearTimeout(this.relojAvisos);
    this.relojAvisos = undefined;
  }

  private cargarAvisoGlobal() {
    if (this.asistida) return;
    this.consultaAvisos = this.api.avisos().pipe(retry({
      count: 1,
      delay: (error: HttpErrorResponse) => error.status === 0 || error.status === 408 || error.status >= 500
        ? timer(800) : throwError(() => error)
    })).subscribe({
      next: avisos => {
        const dialogo = this.dialogoAvisos.nativeElement;
        if (!avisos?.length || this.pasoActual !== 1 || !dialogo.isConnected || dialogo.open) return;
        this.avisos = avisos;
        this.cdr.detectChanges();
        dialogo.showModal();
        if (this.imagenAvisoActual?.complete) this.medirImagenAviso(this.imagenAvisoActual);
      },
      error: () => { /* El portal de citas sigue disponible si falla la consulta de avisos. */ }
    });
  }

  cerrarAvisoGlobal() {
    this.detenerCarrusel();
    this.dialogoEnlaceAviso.nativeElement.close();
    this.dialogoAvisos.nativeElement.close();
  }

  confirmarEnlaceAviso(enlace: string) {
    const destino = normalizarEnlaceAviso(enlace);
    const dialogo = this.dialogoEnlaceAviso.nativeElement;
    if (!destino || dialogo.open) return;

    this.destinoAviso = destino;
    dialogo.showModal();
    this.actualizarCarrusel();
  }

  volverAlAviso() {
    this.dialogoEnlaceAviso.nativeElement.close();
  }

  reanudarTrasEnlaceAviso() {
    this.destinoAviso = null;
    this.cursorSobreAvisos = this.dialogoAvisos.nativeElement.querySelector('.aviso-contenido:hover') !== null &&
      window.matchMedia('(hover: hover)').matches;
    this.reiniciarCarrusel();
  }

  abrirEnlaceAviso() {
    const destino = this.destinoAviso;
    if (!destino) return;

    this.cerrarAvisoGlobal();
    window.location.assign(destino);
  }

  obtenerIconoCategoria(nombre: string): string { const n = nombre.toLowerCase(); if (n.includes('acta')) return 'fa-file-signature'; if (n.includes('curp')) return 'fa-id-card'; if (n.includes('anotaciones')) return 'fa-pen-clip'; if (n.includes('constancia')) return 'fa-file-circle-check'; if (n.includes('enmienda')) return 'fa-file-pen'; return 'fa-file-lines'; }

  limpiarFormulario(preservarAcuse: boolean = false) { this.ciudadano = { nombre: '', curp: '', correo: '', telefono: '', municipioRegistro: '', estadoRegistro: '' }; this.fechaSeleccionada = ''; this.horaSeleccionada = ''; this.horariosDisponibles = []; this.diasMes.forEach(d => d.seleccionado = false); this.categoriaExpandida = null; this.modoReagendar = false; this.folioReagendar = ''; this.procesandoCita = false; this.curpValida = true; this.mostrarMensajesAyuda = false; this.correoTocado = false; if (!preservarAcuse) this.citaConsultada = null; }

  cargarSedes() {
    this.api.getSedes().subscribe({
      next: (datos: any) => {
        const normalizadas = (datos || []).map((sede: any) => ({
          ...sede,
          direccion: formatearDireccionSede(sede.direccion)
        }));
        this.sedes = ordenarSedesParaMostrar(normalizadas);
        this.cdr.detectChanges();
      }
    });
  }
  esSedeOtrosEstados(sede: any): boolean { return sede?.idSede === ID_OTROS_ESTADOS; }

  get sedesFisicas() { return this.sedes.filter(sede => !this.esSedeOtrosEstados(sede)); }

  cargarTramites() {
    this.consultaTramites?.unsubscribe();
    this.cargandoTramites = Boolean(this.sedeSeleccionada);
    if (!this.sedeSeleccionada) return;

    this.consultaTramites = this.api.getTramites(this.sedeSeleccionada.idSede, this.soloTramitesForaneos).pipe(
      finalize(() => {
        this.cargandoTramites = false;
        this.cdr.markForCheck();
      })
    ).subscribe({
      next: (datos: any) => this.categorias = datos,
      error: () => this.abrirAlerta('Error', 'No se pudieron cargar los trámites de la oficina.', 'error')
    });
  }

  toggleCategoria(idCategoria: number) {
    this.categoriaExpandida = this.categoriaExpandida === idCategoria ? null : idCategoria;
    this.cdr.detectChanges();
  }

  seleccionarSede(sede: any) {
    this.consultaAvisos?.unsubscribe();
    this.soloTramitesForaneos = this.esSedeOtrosEstados(sede);
    this.ciudadano.estadoRegistro = '';
    this.ciudadano.municipioRegistro = '';
    this.municipiosRegistro = [...this.todosLosMunicipiosSLP];
    this.pasoActual = 2;
    this.seleccionarSedeFisica(this.soloTramitesForaneos ? 0 : sede.idSede);
    history.pushState({ paso: 2 }, '', '');
  }

  seleccionarSedeFisica(idSede: number) {
    this.sedeSeleccionada = this.sedesFisicas.find(sede => sede.idSede === idSede) ?? null;
    this.tramiteSeleccionado = null;
    this.categorias = [];
    this.categoriaExpandida = null;
    this.cerradas.clear();
    this.diasBloqueados = [];
    this.consultaFechasExtra?.unsubscribe();
    this.fechasExtra.clear();
    this.fechaInicioAgenda = this.fechaFinAgenda = '';
    this.fechaSeleccionada = this.horaSeleccionada = '';
    this.idCupoExtraSeleccionado = null;
    this.indiceHorarioSeleccionado = -1;
    this.horariosDisponibles = [];
    this.consultaHorarios?.unsubscribe();
    this.cargarReglasCalendario();
    this.cargarTramites();
  }

  seleccionarTramite(tramite: any) {
    if (!this.sedeSeleccionada) return;
    if (this.esOtrosEstados !== (tramite.esForaneo === true)) {
      this.ciudadano.estadoRegistro = '';
      this.ciudadano.municipioRegistro = '';
    }
    this.tramiteSeleccionado = tramite;
    this.generarCalendario();
    this.pasoActual = 3;
    history.pushState({ paso: 3 }, '', '');
    this.cdr.detectChanges();
  }

  renderCaptchaAgendar() {
    let intentos = 0;
    const intentarRenderizar = () => {
      const el = document.getElementById('captcha-agendar');
      if (!el) return;
      if (typeof grecaptcha === 'undefined' || typeof grecaptcha.render !== 'function') {
        if (intentos++ < 40) setTimeout(intentarRenderizar, 250);
        return;
      }
      grecaptcha.ready(() => {
        const contenedor = document.getElementById('captcha-agendar');
        if (!contenedor || contenedor.innerHTML.trim()) return;
        this.widgetIdAgendar = grecaptcha.render(contenedor, {
          sitekey: environment.recaptchaSiteKey
        });
      });
    };
    setTimeout(intentarRenderizar, 0);
  }
  irAPaso4() {
    this.pasoActual = 4;
    this.cargarReglasCalendario();
    this.cargarFechasExtra();
    this.iniciarCuentaRegresiva();
    history.pushState({ paso: 4 }, '', '');
    this.cdr.detectChanges();
    this.renderCaptchaAgendar();
  }

  cambiarMes(delta: number) {
    this.mesActual = new Date(this.mesActual.getFullYear(), this.mesActual.getMonth() + delta, 1);
    this.fechasExtra.clear();
    this.generarCalendario();
    this.cargarFechasExtra();
  }

  private cargarFechasExtra() {
    this.consultaFechasExtra?.unsubscribe();
    if (!this.asistida || this.modoReagendar || !this.sedeSeleccionada || !this.tramiteSeleccionado) return;
    const anio = this.mesActual.getFullYear();
    const mes = this.mesActual.getMonth();
    const prefijo = `${anio}-${String(mes + 1).padStart(2, '0')}`;
    const ultimo = new Date(anio, mes + 1, 0).getDate();
    this.ultimoRefrescoExtra = Date.now();
    this.consultaFechasExtra = this.api.getFechasExtra(this.sedeSeleccionada.idSede, this.tramiteSeleccionado.idTramite,
      `${prefijo}-01`, `${prefijo}-${ultimo}`).subscribe({
      next: fechas => {
        this.fechasExtra = new Set(fechas);
        this.generarCalendario();
        this.cdr.markForCheck();
      },
      error: () => {
        this.fechasExtra.clear();
        this.generarCalendario();
        this.cdr.markForCheck();
      }
    });
  }

  obtenerMesAnioActual(): string {
    const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    return `${meses[this.mesActual.getMonth()]} ${this.mesActual.getFullYear()}`;
  }

  get hayDiasExtra() { return this.diasMes.some(dia => dia.extra); }

  generarCalendario() {
    const year = this.mesActual.getFullYear();
    const month = this.mesActual.getMonth();
    const primerDia = new Date(year, month, 1);
    const ultimoDia = new Date(year, month + 1, 0);
    this.diasMes = [];
    for (let i = 0; i < primerDia.getDay(); i++) {
      this.diasMes.push({ vacio: true });
    }
    const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Mexico_City' });
    for (let i = 1; i <= ultimoDia.getDate(); i++) {
      const fecha = new Date(year, month, i);
      const fechaStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      const esFinde = fecha.getDay() === 0 || fecha.getDay() === 6;
      const esInhabil = this.diasBloqueados.includes(fechaStr);
      const inicio = this.tramiteSeleccionado?.fechaInicioPermitida?.slice(0,10) || this.fechaInicioAgenda;
      const fin = this.tramiteSeleccionado?.fechaFinPermitida?.slice(0,10) || this.fechaFinAgenda;
      const fueraDeRango = this.tramiteSeleccionado?.limiteDiarioSede === 0 ||
        (inicio && fechaStr < inicio) || (fin && fechaStr > fin);
      const habilitado = fechaStr >= hoy && !esFinde && !esInhabil;
      const seleccionado = this.fechaSeleccionada === fechaStr;
      const extra = habilitado && this.asistida && !this.modoReagendar && this.fechasExtra.has(fechaStr);
      const activo = habilitado && (extra || !fueraDeRango);
      this.diasMes.push({ vacio: false, fecha, dia: i, activo, seleccionado, extra });
    }
  }

  seleccionarFecha(dia: any) {
    if (!dia.activo || dia.vacio) return;
    this.diasMes.forEach(d => d.seleccionado = false);
    dia.seleccionado = true;
    const yyyy = dia.fecha.getFullYear();
    const mm = String(dia.fecha.getMonth() + 1).padStart(2, '0');
    const dd = String(dia.fecha.getDate()).padStart(2, '0');
    this.fechaSeleccionada = `${yyyy}-${mm}-${dd}`;
    this.horaSeleccionada = '';
    this.idCupoExtraSeleccionado = null;
    this.indiceHorarioSeleccionado = -1;
    this.horariosDisponibles = [];
    this.buscarHorariosBackend();
  }

  private iniciarCuentaRegresiva() {
    if (this.intervaloReserva) return;
    this.venceReservaHorario = Date.now() + 10 * 60 * 1000;
    this.actualizarCuentaRegresiva();
    this.intervaloReserva = setInterval(() => this.actualizarCuentaRegresiva(), 1000);
  }

  seleccionarHora(indice: number) {
    const horario = this.horariosDisponibles[indice];
    if (!this.fechaSeleccionada || !horario) return;
    this.horaSeleccionada = horario.hora;
    this.idCupoExtraSeleccionado = horario.idCupoExtra;
    this.indiceHorarioSeleccionado = indice;
  }

  private actualizarCuentaRegresiva() {
    this.segundosReserva = Math.max(0, Math.ceil((this.venceReservaHorario - Date.now()) / 1000));
    if (this.segundosReserva === 0 && this.pasoActual === 4) {
      this.expirarTiempoCalendario();
    }
    this.cdr.detectChanges();
  }

  private expirarTiempoCalendario() {
    this.detenerCuentaRegresiva();
    this.horaSeleccionada = '';
    this.idCupoExtraSeleccionado = null;
    this.indiceHorarioSeleccionado = -1;
    this.fechaSeleccionada = '';
    this.diasMes.forEach(d => d.seleccionado = false);
    this.horariosDisponibles = [];
    this.pasoActual = 3;
    history.replaceState({ paso: 3 }, '', '');
    this.abrirAlerta('Tiempo agotado', 'Pasaron 10 minutos en la selección de fecha y hora. Vuelva a elegir el horario para continuar.', 'warning');
  }

  obtenerCuentaRegresiva(): string {
    const minutos = Math.floor(this.segundosReserva / 60);
    const segundos = this.segundosReserva % 60;
    return `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`;
  }

  private detenerCuentaRegresiva() {
    if (this.intervaloReserva) clearInterval(this.intervaloReserva);
    this.intervaloReserva = null;
    this.venceReservaHorario = 0;
    this.segundosReserva = 0;
  }

  private consultaHorarios?: import('rxjs').Subscription;

  private refrescoHorario = setInterval(() => {
    if (document.hidden || this.pasoActual !== 4 || this.procesandoCita) return;
    if (this.sedeSeleccionada && this.consultaCalendario?.closed) this.cargarReglasCalendario();
    if (this.asistida && this.consultaFechasExtra?.closed && Date.now() - this.ultimoRefrescoExtra >= 15000)
      this.cargarFechasExtra();
    if (this.fechaSeleccionada && this.consultaHorarios?.closed) this.buscarHorariosBackend(true);
  }, 5000);

  buscarHorariosBackend(silencioso = false) {
    this.consultaHorarios?.unsubscribe();
    this.cargandoHorarios = !silencioso;
    const fecha = this.fechaSeleccionada;
    const { idSede } = this.sedeSeleccionada;
    const { idTramite } = this.tramiteSeleccionado;
    const consulta = this.asistida && !this.modoReagendar
      ? this.api.getHorariosAsistidos(idSede, idTramite, fecha)
      : this.api.getHorarios(idSede, idTramite, fecha, this.modoReagendar ? this.folioReagendar : '').pipe(
          map(horas => horas.map(hora => ({ hora, idCupoExtra: null }))));
    this.consultaHorarios = consulta.subscribe({
      next: horas => {
        if (fecha !== this.fechaSeleccionada || this.pasoActual !== 4) { this.cargandoHorarios = false; return; }
        const coincide = (horario?: HorarioAgenda) => horario?.hora === this.horaSeleccionada &&
          horario.idCupoExtra === this.idCupoExtraSeleccionado;
        if (this.horaSeleccionada && !horas.some(coincide)) {
          this.horaSeleccionada = '';
          this.idCupoExtraSeleccionado = null;
          this.abrirAlerta('Horario ocupado', 'Selecciona otro horario disponible.', 'warning');
        }
        if (!coincide(horas[this.indiceHorarioSeleccionado]))
          this.indiceHorarioSeleccionado = horas.findIndex(coincide);
        this.horariosDisponibles = horas;
        this.cargandoHorarios = false;
        this.cdr.detectChanges();
      },
      error: error => {
        if (fecha !== this.fechaSeleccionada || this.pasoActual !== 4) return;
        if (error.status === 400) {
          this.horaSeleccionada = '';
          this.idCupoExtraSeleccionado = null;
          this.indiceHorarioSeleccionado = -1;
          this.horariosDisponibles = [];
        }
        if (!silencioso) this.abrirAlerta('Disponibilidad', error.error?.mensaje || 'No se pudieron cargar los horarios.', 'warning');
        this.cargandoHorarios = false;
        this.cdr.detectChanges();
      }
    });
  }

  getBrowserInfo() { const ua = navigator.userAgent; let browser = "Desconocido"; let os = "Desconocido"; if(ua.includes("Firefox")) browser = "Firefox"; else if(ua.includes("Opera") || ua.includes("OPR")) browser = "Opera"; else if(ua.includes("Trident") || ua.includes("MSIE")) browser = "Internet Explorer"; else if(ua.includes("Edge") || ua.includes("Edg")) browser = "Edge"; else if(ua.includes("Chrome")) browser = "Chrome"; else if(ua.includes("Safari")) browser = "Safari"; if(ua.includes("Win")) os = "Windows"; else if(ua.includes("Mac")) os = "MacOS/iOS"; else if(ua.includes("Linux")) os = "Linux"; else if(ua.includes("Android")) os = "Android"; return { browser, os }; }

  confirmarCita() {
    if (this.procesandoCita) return;

    // Al reagendar se conservan el correo y los datos de la cita existente;
    // estas validaciones solo aplican a una cita nueva.
    if (!this.modoReagendar) {
      if (!this.correoTieneFormatoValido()) {
        this.correoTocado = true;
        this.regresarPaso3();
        return;
      }

      if ((this.ciudadano.telefono || '').replace(/\D/g, '').length !== 10 || this.obtenerTelefonoCompleto().length > 15) {
        this.abrirAlerta('Teléfono Inválido', 'Captura los 10 dígitos del teléfono antes de reservar.', 'warning');
        return;
      }
    }

    const token = typeof grecaptcha !== 'undefined'
      ? grecaptcha.getResponse(this.widgetIdAgendar)
      : null;
    if (!token) {
      this.abrirAlerta('Seguridad', 'Por favor, marque la casilla "No soy un robot".', 'warning');
      return;
    }

    this.procesandoCita = true;
    this.citaConsultada = null;

    const solicitud = {
      curp: this.ciudadano.curp,
      nombre: this.ciudadano.nombre,
      asistida: this.asistida, correo: this.ciudadano.correo.trim(),
      idCupoExtra: this.asistida && !this.modoReagendar ? this.idCupoExtraSeleccionado : undefined,
      telefono: this.obtenerTelefonoCompleto(),
      municipioRegistro: this.ciudadano.municipioRegistro.trim(),
      estadoRegistro: this.ciudadano.estadoRegistro,
      idTramite: this.tramiteSeleccionado.idTramite,
      idSede: this.sedeSeleccionada.idSede,
      fechaHora: `${this.fechaSeleccionada}T${this.horaSeleccionada}:00`,
      navegador: this.getBrowserInfo().browser,
      sistemaOperativo: this.getBrowserInfo().os,
      captchaToken: token
    };

    const peticion = this.modoReagendar
      ? this.api.reagendarCita(this.folioReagendar, { nuevaFechaHora: solicitud.fechaHora })
      : this.api.agendarCita(solicitud);

    peticion.pipe(
      finalize(() => {
        this.procesandoCita = false;
        try {
          if (typeof grecaptcha !== 'undefined' && this.widgetIdAgendar !== null) {
            grecaptcha.reset(this.widgetIdAgendar);
          }
        } catch (error) {
          console.warn('No se pudo reiniciar el CAPTCHA de agenda.', error);
        } finally {
          this.cdr.detectChanges();
        }
      })
    ).subscribe({
      next: (res: any) => {
        if (this.modoReagendar) {
          this.folioExito = this.folioReagendar;
          this.citaConsultada = {
            folio: this.folioExito,
            tramite: this.tramiteSeleccionado?.nombreTramite || 'Trámite',
            costo: res.costo ?? this.tramiteSeleccionado?.costo ?? 0,
            cuotaAdicional: res.cuotaAdicional ?? this.tramiteSeleccionado?.cuotaAdicional ?? 0,
            fecha: this.fechaSeleccionada,
            hora: this.horaSeleccionada,
            sede: this.sedeSeleccionada?.nombre || '',
            ciudadano: this.ciudadano.nombre,
            curp: this.ciudadano.curp,
            requisitos: this.tramiteSeleccionado?.requisitos || ''
          };
          this.modoReagendar = false;
          this.folioReagendar = '';
          this.detenerCuentaRegresiva();
          this.pasoActual = 5;
          history.pushState({ paso: 5 }, '', '');
          this.limpiarFormulario(true);
          return;
        }

        this.folioExito = res.folio;
        this.detenerCuentaRegresiva();
        this.citaConsultada = {
          folio: this.folioExito,
          tramite: this.tramiteSeleccionado.nombreTramite,
          costo: res.costo ?? this.tramiteSeleccionado.costo,
          cuotaAdicional: res.cuotaAdicional ?? this.tramiteSeleccionado.cuotaAdicional ?? 0,
          fecha: this.fechaSeleccionada,
          hora: this.horaSeleccionada,
          sede: this.sedeSeleccionada.nombre,
          ciudadano: this.ciudadano.nombre,
          curp: this.ciudadano.curp,
          requisitos: this.tramiteSeleccionado.requisitos
        };
        this.pasoActual = 5;
        history.pushState({ paso: 5 }, '', '');
        this.ciudadano = { nombre: '', curp: '', correo: '', telefono: '', municipioRegistro: '', estadoRegistro: '' };
        this.fechaSeleccionada = '';
        this.horaSeleccionada = '';
        this.idCupoExtraSeleccionado = null;
        this.indiceHorarioSeleccionado = -1;
        this.horariosDisponibles = [];
        this.diasMes.forEach(d => d.seleccionado = false);
        this.modoReagendar = false;
        this.folioReagendar = '';
        this.curpValida = true;
        this.mostrarMensajesAyuda = false;
        this.correoTocado = false;
      },
      error: (err: any) => {
        if (err.status === 409 && this.fechaSeleccionada) {
          this.horaSeleccionada = '';
          this.idCupoExtraSeleccionado = null;
          this.indiceHorarioSeleccionado = -1;
          this.cargarFechasExtra();
          this.buscarHorariosBackend();
        }
        const mensaje = err?.error?.mensaje || (this.modoReagendar
          ? 'No se pudo reagendar la cita. Inténtelo de nuevo.'
          : 'No se pudo registrar la cita. Inténtelo de nuevo.');
        this.abrirAlerta(this.modoReagendar ? 'Error' : 'Alerta', mensaje, 'warning');
      }
    });
  }
  async descargarAcuseOficial() {
    if (!this.citaConsultada) return;
    try {
      await descargarAcuseCita(this.citaConsultada);
    } catch {
      this.abrirAlerta('Error', 'No se pudo generar el PDF.', 'error');
    }
  }

  regresarPaso1() { this.detenerCuentaRegresiva(); this.pasoActual = 1; this.soloTramitesForaneos = false; this.seleccionarSedeFisica(0); this.limpiarFormulario(); history.pushState({ paso: 1 }, '', ''); this.cdr.detectChanges(); }
  regresarPaso2() { this.detenerCuentaRegresiva(); this.pasoActual = 2; this.tramiteSeleccionado = null; history.pushState({ paso: 2 }, '', ''); this.cdr.detectChanges(); }
  regresarPaso3() { this.detenerCuentaRegresiva(); this.pasoActual = 3; history.pushState({ paso: 3 }, '', ''); this.cdr.detectChanges(); }
}
