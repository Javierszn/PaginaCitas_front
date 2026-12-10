import { ActualizarPanelComponent } from '../../actualizar-panel';
import { CuposExtraComponent, ReporteCuposExtra } from '../../cupos-extra';
import {PdfComponent,PeriodoComponent} from '../../periodo';
import { coincide, enPeriodo, periodo, todasLasPaginas } from '../../filtros';
import { HostListener } from '@angular/core';
import { Component, inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ApiService, AvisoPortal } from '../../api.service';
import { normalizarEnlaceAviso } from '../../enlace-aviso';
import { AlertService } from '../../alert.service';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { environment } from '../../../environments/environment';
import { PHONE_COUNTRY_CODES, formatPhoneForApi, maxNationalPhoneDigits, parsePhoneForEditor } from '../../phone-utils';
import { ID_OTROS_ESTADOS, ordenarSedesParaMostrar } from '../../sede-utils';
import { paginaLocal, PaginacionComponent } from '../../paginacion';
import { OficialiasComponent } from '../../oficialias';

declare var grecaptcha: any;

interface ServicioAgenda {
  idTramite: number;
  nombreTramite: string;
  costo: number | null;
  cuotaAdicional: number | null;
  admiteCuota: boolean;
  activo: boolean;
}

@Component({
  selector: 'app-super-admin',
  standalone: true,
  imports: [ActualizarPanelComponent, CuposExtraComponent, OficialiasComponent, PdfComponent,PeriodoComponent, CommonModule, FormsModule, RouterModule, PaginacionComponent],
  templateUrl: './super-admin.html',
  styleUrls: ['./super-admin.css']
})
export class SuperAdminComponent implements OnInit, OnDestroy {
  usuarioSesion: any = null;
  sedes: any[] = [];
  usuariosSistema: any[] = [];
  rolesDisponibles: any[] = [];
  categoriasAdmin: any[] = [];
  sedeConfiguracion = 0;
  ayudaMultiplicador: { clave: string; abierta: boolean } | null = null;

  posicionarAyudaMultiplicador(control: HTMLElement) {
    const ayuda = control.querySelector<HTMLElement>('.agenda-ayuda');
    if (!ayuda) return;

    const margen = 12;
    const vista = window.visualViewport;
    const izquierda = vista?.offsetLeft ?? 0;
    const arriba = vista?.offsetTop ?? 0;
    const ancho = vista?.width ?? document.documentElement.clientWidth;
    const alto = vista?.height ?? window.innerHeight;
    ayuda.style.maxWidth = `${ancho - 2 * margen}px`;

    const ancla = control.getBoundingClientRect();
    const { width, height } = ayuda.getBoundingClientRect();
    const centro = ancla.left + ancla.width / 2;
    const x = Math.min(Math.max(centro - width / 2, izquierda + margen), izquierda + ancho - width - margen);
    const espacioArriba = ancla.top - arriba;
    const espacioAbajo = arriba + alto - ancla.bottom;
    ayuda.style.left = `${x - ancla.left}px`;
    ayuda.style.setProperty('--agenda-ayuda-flecha', `${centro - x}px`);
    control.classList.toggle('agenda-ayuda-abajo', espacioArriba < height + margen + 8 && espacioAbajo > espacioArriba);
  }

  alternarAyudaMultiplicador(clave: string, control: HTMLElement) {
    const estabaAbierta = this.ayudaMultiplicador?.clave === clave && this.ayudaMultiplicador.abierta;
    this.posicionarAyudaMultiplicador(control);
    this.ayudaMultiplicador = { clave, abierta: !estabaAbierta };
  }

  entrarAyudaMultiplicador(clave: string, control: HTMLElement, evento: PointerEvent) {
    if (evento.pointerType === 'mouse' && this.ayudaMultiplicador?.abierta === false)
      this.restablecerAyudaMultiplicador(clave);
    this.posicionarAyudaMultiplicador(control);
  }

  salirAyudaMultiplicador(clave: string, control: HTMLElement, evento: PointerEvent) {
    if (evento.pointerType !== 'mouse' || this.ayudaMultiplicador?.clave !== clave) return;
    this.ayudaMultiplicador = control.matches(':focus-within') ? { clave, abierta: false } : null;
  }

  restablecerAyudaMultiplicador(clave: string) {
    if (this.ayudaMultiplicador?.clave === clave) this.ayudaMultiplicador = null;
  }

  @HostListener('document:pointerdown', ['$event.target'])
  cerrarAyudaMultiplicadorFuera(target: EventTarget | null) {
    if (this.ayudaMultiplicador?.abierta && !(target instanceof Element && target.closest('.agenda-ayuda-control'))) {
      this.ayudaMultiplicador = null;
    }
  }

  readonly idSedeOtrosEstados = ID_OTROS_ESTADOS;
  get sedesConfigurables() {
    return this.sedes.filter(sede => Number(sede.idSede) !== this.idSedeOtrosEstados);
  }
  nuevoUsuario = { username: '', password: '', nombreCompleto: '', idRol: 2, idSede: 1 };
  mostrarPasswordNuevoUsuario = false;
  datosPersonal = { idUsuario: 0, nombreCompleto: '', username: '' };
  guardandoDatosPersonal = false;
  errorDatosPersonal = '';
  registroAccesos: any[] = [];
  filtroSedeAccesos = 0;
  fechaAccesos: string = '';
  textoBusquedaAccesos: string = '';
  cargandoAccesos: boolean = false;
  paginaActualAccesos: number = 1;
  totalPaginasAccesos: number = 1;
  diasInhabilesAdmin: any[] = [];
  paginaDias = 1;
  nuevoDiaInhabil = { fecha: '', motivo: '', idSede: null as number | null };
  guardandoDia = false;
  notificacionesNuevas: number = 0;
  mostrarBandeja: boolean = false;
  siteKeyRecaptcha: string = environment.recaptchaSiteKey;
  mostrarModalPeticion: boolean = false;
  misPeticiones: any[] = [];
  avisoDesde = ''; avisoHasta = ''; avisoTexto = '';
  get avisosVisibles() {
    return this.misPeticiones.filter(p => enPeriodo(p.fecha,this.avisoDesde,this.avisoHasta)
      && coincide(this.avisoTexto,p.tipo,p.descripcion,p.respuesta,p.estatus));
  }
  nuevaPeticion = { tipo: 'SOPORTE TÉCNICO', descripcion: '' };
  mostrarMiCuenta = false;
  guardandoPerfil = false;
  correoPerfil = '';
  telefonoPerfil = '';
  ladaPerfil = '52';
  ladasPaises = PHONE_COUNTRY_CODES;
  maximoTelefonoPerfil(): number { return maxNationalPhoneDigits(this.ladaPerfil); }
  normalizarTelefonoPerfil() { this.telefonoPerfil = (this.telefonoPerfil || '').replace(/\D/g, '').slice(0, this.maximoTelefonoPerfil()); }

  // === MONITOREO Y BLOQUEO DE IPs (ANTI-COYOTES) ===
  filtroSedeIps = 0;
  vistaIps: 'sospechosas' | 'bloqueadas' | 'todas' = 'sospechosas';
  umbralSospechaIps = 2;
  busquedaIp = '';
  private busquedaIpAplicada = '';
  paginaIps = 1;
  cargandoIps = false;
  ipsResumen: any = {
    totalIpsRegistradas: 0,
    ipsSospechosasCount: 0,
    totalCitasActivasAnalizadas: 0,
    ipsBloqueadasActivasCount: 0,
    ultimaActualizacion: null
  };
  listaIps: any[] = [];
  listaIpsBloqueadas: any[] = [];
  paginaCitasIp = 1;
  paginaBloqueosIp = 1;
  private detalle?: import('rxjs').Subscription;
  private agenda?: import('rxjs').Subscription;

  mostrarModalBloqueoIp = false;
  bloqueoForm = { ipOrigen: '', idSede: 0, motivo: 'Posible gestor externo / cibercafé acaparando citas' };
  procesandoBloqueoIp = false;

  mostrarModalHistorialIp = false;
  cargandoHistorialIp = false;
  historialIpActual: any = null;
  motivoBloqueoHistorial = 'Posible gestor externo / cibercafé acaparando citas';
  idSedeBloqueoHistorial = 0;

  private api = inject(ApiService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private alertService = inject(AlertService);

  private personalEnCurso?: import('rxjs').Subscription;
  private diasEnCurso?: import('rxjs').Subscription;
  private consultaIps?: import('rxjs').Subscription;
  ipDesde = ''; ipHasta = '';
  personal = ''; sedePersonal = 0; rolPersonal = ''; estadoPersonal = '';
  paginaPersonal = 1;
  diaDesde = ''; diaHasta = ''; motivoFiltro = '';
  sedeFiltroDias: number | 'todos' = 'todos';
  get personalVisible() {
    return this.usuariosSistema.filter(u => (!this.sedePersonal || Number(u.idSede) === Number(this.sedePersonal))
      && (!this.rolPersonal || u.rol === this.rolPersonal)
      && (!this.estadoPersonal || Boolean(u.activo) === (this.estadoPersonal === 'activo'))
      && coincide(this.personal, u.nombreCompleto, u.username, u.rol));
  }
  get vistaPersonal() {
    const personal = this.personalVisible;
    const porPagina = 10;
    const totalPaginas = Math.max(1, Math.ceil(personal.length / porPagina));
    const pagina = Math.min(this.paginaPersonal, totalPaginas);
    const inicio = (pagina - 1) * porPagina;
    return {
      filas: personal.slice(inicio, inicio + porPagina),
      total: personal.length,
      pagina,
      totalPaginas
    };
  }

  limpiarFiltrosPersonal() {
    this.personal = this.rolPersonal = this.estadoPersonal = '';
    this.sedePersonal = 0;
    this.paginaPersonal = 1;
  }

  pdfPersonal() {
    const personal = this.personalVisible;
    if (!personal.length) {
      this.alertService.mostrarAlerta('Sin resultados', 'No hay personal para los filtros seleccionados.', 'warning');
      return;
    }
    const nombreSede = (id: number) => this.sedes.find(sede => Number(sede.idSede) === Number(id))?.nombre;
    const estado = this.estadoPersonal === 'activo' ? 'Activo' : 'Bloqueado';
    const filtros = [
      `Sede: ${this.sedePersonal ? nombreSede(this.sedePersonal) ?? `Sede ${this.sedePersonal}` : 'Todas las sedes'}`,
      `Rol: ${this.rolPersonal || 'Todos los roles'}`,
      `Estado: ${this.estadoPersonal ? estado : 'Todos los estados'}`,
      `Búsqueda: ${this.personal.trim() || 'Sin búsqueda'}`
    ];
    const filas = personal.map(usr => [
      usr.nombreCompleto, usr.username, nombreSede(usr.idSede) ?? usr.sede ?? `Sede ${usr.idSede}`,
      usr.rol, usr.activo ? 'Activo' : 'Bloqueado'
    ]);
    this.generarReporteInstitucional('Gestión de Personal', filtros, ['Nombre', 'Usuario', 'Sucursal / Sede', 'Rol', 'Estado'],
      filas, 'Reporte_Personal');
  }
  get diasVisibles() {
    return this.diasInhabilesAdmin.filter(d => enPeriodo(d.fecha, this.diaDesde, this.diaHasta)
      && (this.sedeFiltroDias === 'todos' || d.idSede == null || d.idSede === this.sedeFiltroDias)
      && coincide(this.motivoFiltro, d.motivo));
  }
  get vistaDias() { return paginaLocal(this.diasVisibles, this.paginaDias, 10); }
  get vistaIpsPaginada() {
    return paginaLocal(this.vistaIps === 'bloqueadas' ? this.listaIpsBloqueadas : this.listaIps, this.paginaIps, 10);
  }
  get vistaCitasIp() { return paginaLocal<any>(this.historialIpActual?.citas ?? [], this.paginaCitasIp, 10); }
  get vistaBloqueosIp() { return paginaLocal<any>(this.historialIpActual?.historialBloqueos ?? [], this.paginaBloqueosIp, 10); }
  tipoFiltro = '';
  hasta = '';
  private listado?: import('rxjs').Subscription;
  imagen=''; vista=''; enlaceAviso=''; avisos: AvisoPortal[]=[]; publicando=false; lista=false;
  avisoEditando: { aviso: AvisoPortal; urlImagen: string; archivo: string; enlace: string; error: string; leyendo: boolean } | null = null;
  cargarAvisos(){
    this.api.avisos().subscribe({next:items=>{this.avisos=items;this.cdr.detectChanges()},
      error:()=>this.alertService.mostrarAlerta('Avisos','No se pudieron consultar los avisos.','error')});
  }
  async archivo(e: Event, editar = false) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const edicion = editar ? this.avisoEditando : null;
    if (editar && (!edicion || edicion.leyendo)) return;
    if (edicion) edicion.leyendo = true;
    try {
      if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 3145728)
        throw new Error('Selecciona un PNG o JPG de hasta 3 MB.');
      const imagen = await new Promise<string>((resolver, rechazar) => {
        const lector = new FileReader();
        lector.onerror = () => rechazar(new Error('No se pudo leer el archivo.'));
        lector.onload = () => resolver(String(lector.result));
        lector.readAsDataURL(file);
      });
      if (edicion) {
        if (this.avisoEditando === edicion) Object.assign(edicion, { archivo: imagen, urlImagen: '', error: '' });
      } else {
        this.imagen = '';
        this.lista = false;
        this.vista = imagen;
      }
    } catch (err: unknown) {
      const mensaje = err instanceof Error ? err.message : 'No se pudo leer el archivo.';
      if (edicion) edicion.error = mensaje;
      else this.alertService.mostrarAlerta('Revisa la imagen', mensaje, 'warning');
    } finally {
      if (edicion) edicion.leyendo = false;
      this.cdr.markForCheck();
    }
  }

  abrirEdicionAviso(aviso: AvisoPortal, dialogo: HTMLDialogElement) {
    this.avisoEditando = {
      aviso, urlImagen: aviso.imagenUrl.startsWith('https://') ? aviso.imagenUrl : '',
      enlace: aviso.enlaceUrl ?? '', archivo: '', error: '', leyendo: false
    };
    this.cdr.detectChanges();
    dialogo.showModal();
  }

  guardarEdicionAviso(dialogo: HTMLDialogElement) {
    const edicion = this.avisoEditando;
    if (!edicion || edicion.leyendo || this.publicando) return;
    edicion.error = '';
    const urlImagen = edicion.urlImagen.trim();
    const nuevaUrl = urlImagen !== edicion.aviso.imagenUrl ? normalizarEnlaceAviso(urlImagen) : null;
    if (urlImagen && urlImagen !== edicion.aviso.imagenUrl && !nuevaUrl?.startsWith('https://')) {
      edicion.error = 'Escribe una URL HTTPS válida para la imagen.';
      return;
    }
    const textoEnlace = edicion.enlace.trim();
    const cambioEnlace = textoEnlace !== (edicion.aviso.enlaceUrl ?? '');
    const enlace = normalizarEnlaceAviso(textoEnlace);
    if (cambioEnlace && textoEnlace && !enlace) {
      edicion.error = 'Escribe un enlace HTTP o HTTPS válido, sin credenciales y de hasta 500 caracteres.';
      return;
    }
    const imagen = edicion.archivo || nuevaUrl || undefined;
    if (!imagen && !cambioEnlace) {
      dialogo.close();
      return;
    }
    this.publicando = true;
    this.api.editarAviso(edicion.aviso.idAviso, { imagen, enlaceUrl: cambioEnlace ? enlace ?? '' : undefined }).subscribe({
      next: () => {
        this.publicando = false;
        dialogo.close();
        this.cargarAvisos();
        this.alertService.mostrarAlerta('Aviso actualizado', 'Los cambios ya aparecen en el portal ciudadano.', 'success');
      },
      error: err => {
        this.publicando = false;
        edicion.error = this.extraerError(err, 'No se pudieron guardar los cambios del aviso.');
        this.cdr.markForCheck();
      }
    });
  }
  publicar(id?:number){
    const retirar=id!==undefined, imagen=this.vista;
    if(this.publicando||(!retirar&&!this.lista))return;
    const enlace = retirar ? null : normalizarEnlaceAviso(this.enlaceAviso);
    if (!retirar && this.enlaceAviso.trim() && !enlace) {
      this.alertService.mostrarAlerta('Revisa el enlace', 'Escribe una dirección HTTP o HTTPS válida, sin credenciales y de hasta 500 caracteres.', 'warning');
      return;
    }
    this.alertService.mostrarConfirmacion(retirar?'¿Retirar este aviso?':'¿Publicar este aviso?',
      retirar?'Solo este aviso dejará de mostrarse en el portal.':'La imagen aparecerá al inicio del carrusel junto con los avisos publicados.',()=>{
      this.publicando=true;
      this.api.publicar(retirar?'':imagen,retirar,id,enlace).subscribe({
        next:()=>{
          if(!retirar){this.imagen=this.vista=this.enlaceAviso='';this.lista=false}
          this.publicando=false;this.cargarAvisos();
          this.alertService.mostrarAlerta(retirar?'Aviso retirado':'Aviso publicado','El carrusel del portal se actualizó.','success');
        },
        error:err=>{this.publicando=false;this.cdr.detectChanges();this.alertService.mostrarAlerta('No se guardó el cambio',err.error?.mensaje || 'Revisa la imagen y vuelve a intentarlo.','error')}
      });
    });
  }
  nombreSedeDia(idSede: number | null): string {
    return idSede === null ? 'Todas las sedes' :
      this.sedesConfigurables.find(sede => sede.idSede === idSede)?.nombre ?? `Sede ${idSede}`;
  }

  pdfDias() {
    const filas = this.diasVisibles
      .map(dia => [String(dia.fecha).slice(0, 10), dia.sede || this.nombreSedeDia(dia.idSede ?? null), dia.motivo ?? ''])
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([fecha, sede, motivo]) => [this.fechaParaReporte(fecha), sede, motivo]);
    if (!filas.length) {
      this.alertService.mostrarAlerta('Sin resultados', 'No hay días inhábiles para los filtros seleccionados.', 'warning');
      return;
    }

    const filtros = [`Desde ${this.fechaParaReporte(this.diaDesde) || 'el inicio'} hasta ${this.fechaParaReporte(this.diaHasta) || 'la última fecha'}`];
    if (this.motivoFiltro.trim()) filtros.push(`Motivo: ${this.motivoFiltro.trim()}`);
    const alcance = this.sedeFiltroDias === 'todos'
      ? 'Todas las sedes'
      : `${this.nombreSedeDia(this.sedeFiltroDias)} (incluye cierres globales)`;
    filtros.push(`Alcance: ${alcance}`);
    this.generarReporteInstitucional('Días inhábiles', filtros, ['Fecha', 'Sede', 'Motivo'], filas, 'Dias_inhabiles');
  }

  private fechaParaReporte(fecha: string) {
    return fecha ? fecha.split('-').reverse().join('/') : '';
  }

  private generarReporteInstitucional(titulo: string, filtros: string[], encabezados: string[],
    filas: (string | number)[][], archivo: string, orientation: 'portrait' | 'landscape' = 'portrait') {
    const documento = new jsPDF({ orientation });
    const anchoPagina = documento.internal.pageSize.getWidth();
    const imagen = new Image();
    const generarTabla = (inicioY: number) => {
      documento.setFontSize(13);
      documento.setTextColor(5, 90, 28);
      documento.setFont('helvetica', 'bold');
      documento.text(titulo, 14, inicioY);
      documento.setFontSize(9);
      documento.setFont('helvetica', 'normal');
      documento.setTextColor(80, 80, 80);
      const fecha = new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' });
      documento.text(`Generado el: ${fecha} por ${this.usuarioSesion?.username || 'Sistema'}`, 14, inicioY + 6);
      const sede = documento.splitTextToSize(`Sede operativa del usuario: ${this.usuarioSesion?.sede || 'Global'}`, anchoPagina - 30);
      documento.text(sede, 14, inicioY + 11);
      const posicionY = inicioY + 11 + sede.length * 5;
      documento.setFont('helvetica', 'bold');
      const lineasFiltro = documento.splitTextToSize(`Filtros aplicados: ${filtros.join(' · ')}`, anchoPagina - 30);
      documento.text(lineasFiltro, 14, posicionY);

      autoTable(documento, {
        head: [encabezados],
        body: filas,
        startY: posicionY + lineasFiltro.length * 4 + 4,
        theme: 'grid',
        headStyles: { fillColor: [5, 90, 28], textColor: 255 },
        styles: { fontSize: 8, cellPadding: 2 }
      });
      documento.save(`${archivo}_${Date.now()}.pdf`);
    };
    imagen.onload = () => {
      documento.addImage(imagen, 'PNG', (anchoPagina - 180) / 2, 10, 180, 25);
      generarTabla(45);
    };
    imagen.onerror = () => {
      documento.setFontSize(16);
      documento.setTextColor(5, 90, 28);
      documento.text('Registro Civil del Estado de San Luis Potosí', 14, 15);
      generarTabla(25);
    };
    imagen.src = 'images/Sin_titulo.png';
  }

  pdfCuposExtra(reporte: ReporteCuposExtra) {
    this.generarReporteInstitucional('Cupos Extra de Informes-Agendador', reporte.filtros,
      ['Sede', 'Categoría', 'Fecha', 'Horario / modo', 'Duración', 'Multiplicador', 'Usadas / cupo', 'Creado por', 'Estado'],
      reporte.filas, 'Reporte_Cupos_Extra', 'landscape');
  }

  ngOnInit() {
    this.cargarAvisos();
    const sessionUser = sessionStorage.getItem('usuarioRC');
    if (sessionUser) {
      this.usuarioSesion = JSON.parse(sessionUser);
      if (this.usuarioSesion.rol !== 'Super Administrador' && this.usuarioSesion.rol !== 'Dirección') { this.router.navigate(['/admin/dashboard']); return; }
      this.cargarSedes();
      this.refrescarNotificaciones();
      this.intervaloPeticiones = setInterval(() => {
        if (document.hidden) return;
        this.refrescarNotificaciones();
        if (!this.hayPendientes && !this.guardandoAgenda && this.agenda?.closed) this.cargarTramitesAdmin(true);
        if (this.mostrarModalHistorialIp && this.historialIpActual && this.detalle?.closed)
          this.verHistorialIp(this.historialIpActual.ipOrigen,true);
        if (this.diasEnCurso?.closed) this.cargarReglasCalendario();
        if (this.usuarioSesion.rol === 'Super Administrador') {
          if (this.personalEnCurso?.closed) this.cargarUsuariosAdmin();
          if (this.listado?.closed) this.cargarAccesosAdmin(this.paginaActualAccesos, true);
          if (this.consultaIps?.closed) this.cargarPanelIps(false);
        }
      }, 5000);
      if (this.usuarioSesion.rol === 'Dirección') {
        this.cargarReglasCalendario();
        return;
      }
      this.cargarUsuariosAdmin(); this.cargarRoles(); this.cargarAccesosAdmin(1); this.cargarReglasCalendario();
      this.cargarPanelIps(true);
      

    } else { this.router.navigate(['/login$&6']); }
  }

  private intervaloPeticiones?: ReturnType<typeof setInterval>;
  private consultaPeticiones?: import('rxjs').Subscription;

  private refrescarNotificaciones() {
    if (this.consultaPeticiones && !this.consultaPeticiones.closed) return;
    if (this.usuarioSesion?.rol === 'Dirección') {
      this.cargarMisPeticiones(true);
      return;
    }
    this.consultaPeticiones = this.api.contarPeticionesPendientes().subscribe({
      next: cantidad => {
        this.notificacionesNuevas = cantidad;
        this.cdr.markForCheck();
      },
      error: () => {}
    });
  }

  abrirSoporte() {
    this.api.marcarLeidasAdmin().subscribe({error: () => {}});
    this.router.navigate(['/admin/soporte']);
  }

  ngOnDestroy() {
    this.listado?.unsubscribe(); this.consultaIps?.unsubscribe(); clearInterval(this.intervaloPeticiones);
    this.consultaPeticiones?.unsubscribe();
    this.detalle?.unsubscribe(); this.agenda?.unsubscribe(); this.personalEnCurso?.unsubscribe(); this.diasEnCurso?.unsubscribe();
  }

  extraerError(err: any, msg: string): string {
    const body = err?.error;
    if (typeof body === 'string' && body.trim()) return body;
    if (body?.mensaje || body?.detail || body?.title) return body.mensaje || body.detail || body.title;
    if (body?.errors && typeof body.errors === 'object') {
      const detalles = Object.values(body.errors).flat().filter(Boolean);
      if (detalles.length) return detalles.join(' ');
    }
    return msg;
  }
  regresarADashboard() { this.router.navigate(['/admin/dashboard']); }
  abrirMiCuenta() { this.correoPerfil = this.usuarioSesion?.correo || ''; const telefono = parsePhoneForEditor(this.usuarioSesion?.telefono); this.ladaPerfil = telefono.codigo; this.telefonoPerfil = telefono.numero; this.mostrarMiCuenta = true; }
  guardarMiCuenta() {
    const correo = this.correoPerfil.trim();
    const telefonoLocal = this.telefonoPerfil.replace(/\D/g, '');
    const telefono = formatPhoneForApi(this.ladaPerfil, telefonoLocal);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) { this.alertService.mostrarAlerta('Correo inválido', 'Captura un correo electrónico válido.', 'warning'); return; }
    if (telefonoLocal.length < 7 || telefonoLocal.length > this.maximoTelefonoPerfil()) { this.alertService.mostrarAlerta('Teléfono inválido', `Captura un número de 7 a ${this.maximoTelefonoPerfil()} dígitos para la lada seleccionada.`, 'warning'); return; }
    this.guardandoPerfil = true;
    this.api.actualizarPerfil(this.usuarioSesion.idUsuario, { correo, telefono }).subscribe({
      next: (res: any) => { this.usuarioSesion.correo = res.correo || correo; this.usuarioSesion.telefono = res.telefono || telefono; sessionStorage.setItem('usuarioRC', JSON.stringify(this.usuarioSesion)); this.guardandoPerfil = false; this.mostrarMiCuenta = false; this.alertService.mostrarAlerta('Actualizado', res.mensaje || 'Tus datos de contacto se actualizaron.', 'success'); this.cdr.detectChanges(); },
      error: (err: any) => { this.guardandoPerfil = false; this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudieron actualizar los datos.'), 'error'); this.cdr.detectChanges(); }
    });
  }
  irABitacora() { this.router.navigate(['/admin/bitacora']); }
  irASuperAdmin() { this.router.navigate(['/admin/super']); }

  cerrarSesion() {
    if (this.usuarioSesion?.idAcceso) { this.api.logout(this.usuarioSesion.idAcceso).subscribe({ next: () => this.limpiarRastrosDeSesion(), error: () => this.limpiarRastrosDeSesion() }); }
    else { this.limpiarRastrosDeSesion(); }
  }

  limpiarRastrosDeSesion() { sessionStorage.removeItem('usuarioRC'); sessionStorage.removeItem('pasoRC'); this.router.navigate(['/login$&6']); }
  sedeConfigurable(id: number) {
    return this.sedesConfigurables.some(sede => Number(sede.idSede) === Number(id));
  }

  cargarSedes(actualizarDependencias = false) {
    this.api.getSedes().subscribe({
      next: (datos: any) => {
        this.sedes = ordenarSedesParaMostrar(datos);
        const sedeAnterior = this.sedeConfiguracion;
        const primeraSede = Number(this.sedesConfigurables[0]?.idSede ?? 0);
        const sedeSesion = this.sedesConfigurables.find(sede => sede.idSede === Number(this.usuarioSesion.idSede));
        if (!this.sedeConfigurable(this.sedeConfiguracion)) this.sedeConfiguracion = primeraSede;
        if (!this.sedeConfigurable(this.nuevoUsuario.idSede)) this.nuevoUsuario.idSede = sedeSesion?.idSede ?? primeraSede;

        if (sedeSesion && sedeSesion.nombre !== this.usuarioSesion.sede) {
          this.usuarioSesion.sede = sedeSesion.nombre;
          sessionStorage.setItem('usuarioRC', JSON.stringify(this.usuarioSesion));
        }
        if (actualizarDependencias) this.actualizarSelectoresSede();
        if (sedeAnterior !== this.sedeConfiguracion || !actualizarDependencias) this.cargarTramitesAdmin();
        else if (!this.hayPendientes && !this.guardandoAgenda) this.cargarTramitesAdmin(true);
        this.cdr.detectChanges();
      },
      error: () => this.alertService.mostrarAlerta('No se pudieron actualizar las sedes', 'Inténtalo de nuevo.', 'error')
    });
  }

  private actualizarSelectoresSede() {
    if (this.nuevoDiaInhabil.idSede !== null && !this.sedeConfigurable(this.nuevoDiaInhabil.idSede))
      this.nuevoDiaInhabil = { fecha: '', motivo: '', idSede: null };
    if (this.sedeFiltroDias !== 'todos' && !this.sedeConfigurable(this.sedeFiltroDias)) {
      this.sedeFiltroDias = 'todos';
      this.paginaDias = 1;
    }
    this.cargarReglasCalendario();

    if (this.usuarioSesion.rol !== 'Super Administrador') return;
    if (this.sedePersonal && !this.sedeConfigurable(this.sedePersonal)) {
      this.sedePersonal = 0;
      this.paginaPersonal = 1;
    }
    if (this.filtroSedeAccesos && !this.sedeConfigurable(this.filtroSedeAccesos)) {
      this.filtroSedeAccesos = 0;
      this.cargarAccesosAdmin(1);
    }
    if (this.filtroSedeIps && !this.sedeConfigurable(this.filtroSedeIps)) {
      this.filtroSedeIps = 0;
      this.cargarPanelIps(false);
    }
    this.cargarUsuariosAdmin();
  }
  cargarUsuariosAdmin() {
    this.personalEnCurso?.unsubscribe();
    this.personalEnCurso = this.api.getUsuarios().subscribe({
      next: usuarios => {
        if (!Array.isArray(usuarios)) return;
        this.usuariosSistema = [...usuarios].sort((a, b) => a.idUsuario - b.idUsuario);
        this.paginaPersonal = this.vistaPersonal.pagina;
        this.cdr.detectChanges();
      }
    });
  }
  cargarRoles() { this.api.getRoles().subscribe({ next: (res: any) => { this.rolesDisponibles = res; const ventanilla = res.find((rol: any) => rol.nombreRol === 'Ventanilla'); if (ventanilla) this.nuevoUsuario.idRol = ventanilla.idRol; this.cdr.detectChanges(); } }); }
  rolPredeterminado(): number { return Number(this.rolesDisponibles.find((rol: any) => rol.nombreRol === 'Ventanilla')?.idRol ?? this.rolesDisponibles[0]?.idRol ?? 2); }

  abrirEdicionPersonal(usuario: { idUsuario: number; nombreCompleto: string; username: string }, dialogo: HTMLDialogElement) {
    const { idUsuario, nombreCompleto, username } = usuario;
    this.datosPersonal = { idUsuario, nombreCompleto, username };
    this.errorDatosPersonal = '';
    dialogo.showModal();
  }

  guardarDatosPersonal(dialogo: HTMLDialogElement) {
    if (this.guardandoDatosPersonal) return;
    const { idUsuario, nombreCompleto, username } = this.datosPersonal;
    const datos = { nombreCompleto: nombreCompleto.trim(), username: username.trim() };
    if (!datos.nombreCompleto || datos.nombreCompleto.length > 100 || !datos.username || datos.username.length > 50) {
      this.errorDatosPersonal = 'Captura un nombre de hasta 100 caracteres y un usuario de hasta 50.';
      return;
    }

    this.guardandoDatosPersonal = true;
    this.errorDatosPersonal = '';
    this.api.editarDatosUsuario(idUsuario, datos).subscribe({
      next: ({ mensaje, cambioUsername }) => {
        this.guardandoDatosPersonal = false;
        dialogo.close();
        if (this.usuarioSesion?.idUsuario === idUsuario && cambioUsername) {
          this.limpiarRastrosDeSesion();
        } else {
          if (this.usuarioSesion?.idUsuario === idUsuario) {
            this.usuarioSesion.nombreCompleto = datos.nombreCompleto;
            sessionStorage.setItem('usuarioRC', JSON.stringify(this.usuarioSesion));
          }
          this.cargarUsuariosAdmin();
        }
        this.alertService.mostrarAlerta('Datos actualizados', mensaje, 'success');
      },
      error: error => {
        this.guardandoDatosPersonal = false;
        this.errorDatosPersonal = this.extraerError(error, 'No se pudieron guardar los datos.');
        this.cdr.markForCheck();
      }
    });
  }

  crearUsuario() {
    this.nuevoUsuario.username = this.nuevoUsuario.username.trim();
    this.nuevoUsuario.nombreCompleto = this.nuevoUsuario.nombreCompleto.trim();
    if (!this.nuevoUsuario.username || !this.nuevoUsuario.password || !this.nuevoUsuario.nombreCompleto) { this.alertService.mostrarAlerta('Atención', 'Completa el nombre, usuario y contraseña temporal.', 'warning'); return; }
    if (!/^(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{6,}$/.test(this.nuevoUsuario.password)) { this.alertService.mostrarAlerta('Contraseña inválida', 'Usa al menos 6 caracteres, una mayúscula, un número y un carácter especial.', 'warning'); return; }
    const payloadSeguro = { ...this.nuevoUsuario, idRol: Number(this.nuevoUsuario.idRol), idSede: Number(this.nuevoUsuario.idSede) };
    this.api.crearUsuario(payloadSeguro).subscribe({
      next: (res: any) => {
        this.alertService.mostrarAlerta('Éxito', res.mensaje || 'Usuario creado correctamente.', 'success');
        this.nuevoUsuario = { username: '', password: '', nombreCompleto: '', idRol: this.rolPredeterminado(),
          idSede: Number(this.sedesConfigurables[0]?.idSede ?? 0) };
        this.paginaPersonal = 1;
        this.cargarUsuariosAdmin();
      },
      error: (err: any) => this.alertService.mostrarAlerta('Error', this.extraerError(err, 'Error al crear el usuario.'), 'error')
    });
  }

  toggleEstadoUsuario(id: number) { this.api.toggleEstadoUsuario(id).subscribe({ next: () => this.cargarUsuariosAdmin(), error: (err: any) => this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo cambiar el estado.'), 'error') }); }
  cambiarPasswordUsuario(id: number) { this.alertService.mostrarInput('Restablecer Contraseña', 'Contraseña temporal:', (pwd?: string) => { if(!pwd) return; if (!/^(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{6,}$/.test(pwd)) { this.alertService.mostrarAlerta('Contraseña inválida', 'Usa al menos 6 caracteres, una mayúscula, un número y un carácter especial.', 'warning'); return; } this.api.cambiarPasswordUsuario(id, { password: pwd }).subscribe({ next: (res: any) => this.alertService.mostrarAlerta('Actualizado', res.mensaje, 'success'), error: (err: any) => this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo actualizar.'), 'error') }); }, 'password'); }
  private rolesEnCambio = new Set<number>();

  rolEnCambio(id: number): boolean {
    return this.rolesEnCambio.has(id);
  }

  cambiarRolUsuario(usuario: { idUsuario: number; idRol: number; username: string }, idRol: number, selector: HTMLSelectElement) {
    selector.value = String(usuario.idRol);
    const rol = this.rolesDisponibles.find(r => r.idRol === idRol);
    if (!rol || usuario.idRol === idRol || this.rolEnCambio(usuario.idUsuario)) return;

    this.alertService.mostrarConfirmacion(
      'Cambiar rol',
      `Asignar el rol ${rol.nombreRol} a ${usuario.username} cerrará su sesión actual.`,
      () => {
        this.rolesEnCambio.add(usuario.idUsuario);
        this.api.cambiarRolUsuario(usuario.idUsuario, idRol).subscribe({
          next: ({ mensaje }) => {
            this.rolesEnCambio.delete(usuario.idUsuario);
            if (this.usuarioSesion?.idUsuario === usuario.idUsuario) {
              this.limpiarRastrosDeSesion();
            } else {
              this.cargarUsuariosAdmin();
            }
            this.alertService.mostrarAlerta('Rol actualizado', mensaje, 'success');
          },
          error: (error: unknown) => {
            this.rolesEnCambio.delete(usuario.idUsuario);
            this.alertService.mostrarAlerta('No se pudo cambiar el rol', this.extraerError(error, 'Inténtalo de nuevo.'), 'error');
          }
        });
      }
    );
  }

  cambiarSedeUsuario(usr: any) { const idSedeNueva = Number(usr.idSede); this.api.cambiarSedeUsuario(usr.idUsuario, { idSede: idSedeNueva }).subscribe({ next: (res: any) => { this.alertService.mostrarAlerta('Actualizado', res.mensaje, 'success'); if (this.usuarioSesion && this.usuarioSesion.idUsuario === usr.idUsuario) { this.usuarioSesion.idSede = idSedeNueva; const sedeEncontrada = this.sedes.find(s => s.idSede === idSedeNueva); if (sedeEncontrada) { this.usuarioSesion.sede = sedeEncontrada.nombre; } sessionStorage.setItem('usuarioRC', JSON.stringify(this.usuarioSesion)); } }, error: (err: any) => { this.cargarUsuariosAdmin(); this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo actualizar.'), 'error'); } }); }

  private cargaAgenda = 0;

  cargarTramitesAdmin(silencioso = false) {
    const carga = ++this.cargaAgenda;
    if (!silencioso) this.categoriasAdmin = [];
    if (!this.sedeConfiguracion) return;
    this.agenda?.unsubscribe();
    this.agenda = this.api.getTramitesAdmin(this.sedeConfiguracion).subscribe({
      next: (datos: any) => {
        if (carga !== this.cargaAgenda || (silencioso && (this.hayPendientes || this.guardandoAgenda))) return;
        this.categoriasAdmin = datos.filter((c:any) => c.tramites?.length).map((c:any) => {
          const t = c.tramites[0];
          const clave = `${c.idCategoria}-${Boolean(c.foraneo)}`;
          const fila = {
            idCategoria: c.idCategoria, nombreCategoria: c.nombreCategoria, activa: c.activa,
            foraneo: Boolean(c.foraneo), clave,
            citasPorHorario: t.citasPorHorario ?? 1,
            preciosPorTramite: c.tramites.map((servicio: any): ServicioAgenda => ({
              idTramite: servicio.idTramite, nombreTramite: servicio.nombreTramite,
              costo: servicio.costo, cuotaAdicional: servicio.cuotaAdicional ?? 0,
              admiteCuota: servicio.admiteCuota, activo: servicio.activo === true
            })),
            duracionMinutos: t.duracionMinutos, limiteDiarioSede: t.limiteDiarioSede,
            fechaInicio: t.fechaInicioPermitida?.slice(0,10) || '', fechaFin: t.fechaFinPermitida?.slice(0,10) || '',
            horaInicio: t.horaApertura?.slice(0,5) || '', horaFin: t.horaCierre?.slice(0,5) || '',
            horasEspecificas: (t.horasEspecificas?.split(',') ?? []) as string[],
            nuevaHora: silencioso ? this.categoriasAdmin.find(previa => previa.clave === clave)?.nuevaHora ?? '' : ''
          };
          return { ...fila, original: JSON.stringify(this.datosAgenda(fila)) };
        });
        this.cdr.detectChanges();
      },
      error: () => !silencioso && this.alertService.mostrarAlerta('Error','No se pudo cargar la agenda de la sede.', 'error')
    });
  }

  private datosAgenda(c:any) {
    return {
      duracionMinutos: Number(c.duracionMinutos), foraneo: c.foraneo,
      citasPorHorario: c.citasPorHorario,
      preciosPorTramite: (c.preciosPorTramite as ServicioAgenda[]).map(p => ({
        idTramite: p.idTramite, costo: p.costo, cuotaAdicional: p.cuotaAdicional, activo: p.activo
      })),
      limiteDiario: c.limiteDiarioSede, fechaInicio: c.fechaInicio || null, fechaFin: c.fechaFin || null,
      horaApertura: c.horaInicio ? c.horaInicio + ':00' : null,
      horaCierre: c.horaFin ? c.horaFin + ':00' : null,
      horasEspecificas: c.horasEspecificas.length ? [...c.horasEspecificas].sort() as string[] : null
    };
  }

  hayServiciosActivos(servicios: ServicioAgenda[]) {
    return servicios.some(servicio => servicio.activo);
  }

  todosServiciosActivos(servicios: ServicioAgenda[]) {
    return servicios.every(servicio => servicio.activo);
  }

  actualizarEstadoServicios(servicios: ServicioAgenda[], activo: boolean) {
    for (const servicio of servicios) servicio.activo = activo;
  }

  @HostListener('window:beforeunload', ['$event'])
  avisarSalida(event: BeforeUnloadEvent) {
    if (this.hayPendientes) { event.preventDefault(); event.returnValue = true; }
  }

  capacidad(c:any) {
    if (c.limiteDiarioSede === 0) return 0;
    const minutos = (hora:string) => Number(hora.slice(0,2))*60 + Number(hora.slice(3));
    const horas = new Set<number>(c.horasEspecificas.map(minutos));
    if (c.horaInicio || c.horaFin) {
      const duracion = Number(c.duracionMinutos);
      if (!c.horaInicio || !c.horaFin || duracion <= 0 || !Number.isFinite(duracion)) return null;
      const fin = minutos(c.horaFin);
      for (let hora = minutos(c.horaInicio); hora + duracion <= fin; hora += duracion) horas.add(hora);
    } else if (!horas.size) {
      return null;
    }
    return Math.min(horas.size * c.citasPorHorario, Number(c.limiteDiarioSede));
  }

  descartar(c:any) {
    const d = JSON.parse(c.original);
    for (const precio of c.preciosPorTramite)
      Object.assign(precio, d.preciosPorTramite.find((p: any) => p.idTramite === precio.idTramite));
    Object.assign(c, { citasPorHorario: d.citasPorHorario, duracionMinutos:d.duracionMinutos,
      limiteDiarioSede:d.limiteDiario, fechaInicio:d.fechaInicio || '', fechaFin:d.fechaFin || '',
      horaInicio:d.horaApertura?.slice(0,5) || '', horaFin:d.horaCierre?.slice(0,5) || '',
      horasEspecificas: d.horasEspecificas ?? [], nuevaHora: '' });
  }

  pendiente(c:any) { return c.original !== JSON.stringify(this.datosAgenda(c)); }
  get hayPendientes() { return this.categoriasAdmin.some(c => this.pendiente(c)); }
  get guardandoAgenda() { return this.categoriasAdmin.some(c => c.guardando); }

  agregarHoraEspecifica(c: { nuevaHora: string; horasEspecificas: string[] }) {
    const hora = c.nuevaHora;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora) || c.horasEspecificas.includes(hora) || c.horasEspecificas.length >= 83) return;
    c.horasEspecificas = [...c.horasEspecificas, hora].sort();
    c.nuevaHora = '';
  }

  cerrarFechas(c: any) {
    const sede = this.sedeConfiguracion;
    this.alertService.mostrarConfirmacion('¿Cerrar fechas?',
      '¿Quitar las fechas habilitadas y cerrar disponibilidad para esta categoría en esta sede? Las citas ya agendadas se conservarán intactas.', () => {
        if (c.guardando || sede !== this.sedeConfiguracion || !this.categoriasAdmin.includes(c)) return;
        c.guardando = true;
        this.api.actualizarCategoria(c.idCategoria, sede, { foraneo: c.foraneo, cerrarFechas: true, aplicarAgenda: false }).subscribe({
          next: (res: any) => {
            c.guardando = false;
            if (!res.cierreAplicado) {
              this.alertService.mostrarAlerta('Actualice la API', 'La API no confirmó el cierre de fechas.', 'warning');
              return;
            }
            Object.assign(c, { fechaInicio: '', fechaFin: '', horaInicio: '', horaFin: '',
              horasEspecificas: [], nuevaHora: '', limiteDiarioSede: 0 });
            c.original = JSON.stringify({ ...JSON.parse(c.original), limiteDiario: 0, fechaInicio: null, fechaFin: null,
              horaApertura: null, horaCierre: null, horasEspecificas: null });
            this.alertService.mostrarAlerta('Fechas cerradas', res.mensaje, 'success');
            this.cdr.markForCheck();
          },
          error: (err: unknown) => {
            c.guardando = false;
            this.alertService.mostrarAlerta('No se pudieron cerrar las fechas', this.extraerError(err, 'Inténtalo de nuevo.'), 'error');
            this.cdr.markForCheck();
          }
        });
      });
  }

  actualizarCategoria(c:any) {
    const datos = this.datosAgenda(c);
    if (c.guardando || !this.pendiente(c)) return;
    if (!Number.isInteger(datos.limiteDiario) || datos.limiteDiario < 0 || datos.preciosPorTramite.some(p =>
          [p.costo, p.cuotaAdicional].some(importe => importe == null || importe < 0 || importe > 99999999.99)) ||
        (c.fechaInicio && c.fechaFin && c.fechaInicio > c.fechaFin)) {
      this.alertService.mostrarAlerta('Revisa la configuración', 'Verifica las fechas, los precios y que el límite diario sea un entero desde cero.', 'warning');
      return;
    }
    if (!!datos.horaApertura !== !!datos.horaCierre) {
      this.alertService.mostrarAlerta('Rango incompleto', 'Completa la hora de inicio y la hora de fin, o deja ambas vacías.', 'warning');
      return;
    }
    if (datos.horaApertura && datos.horaCierre && datos.horaApertura >= datos.horaCierre) {
      this.alertService.mostrarAlerta('Revisa el horario', 'La hora de fin debe ser posterior a la hora de inicio (verifica a. m. y p. m.).', 'warning');
      return;
    }
    c.guardando = true;
    const inicial = JSON.parse(c.original);
    const aplicarAgenda = Object.entries(datos).some(([campo, valor]) =>
      campo !== 'preciosPorTramite' && JSON.stringify(valor) !== JSON.stringify(inicial[campo]));
    const anteriores = inicial.preciosPorTramite as typeof datos.preciosPorTramite;
    const preciosPorTramite = datos.preciosPorTramite.map(servicio => {
      const previo = anteriores.find(p => p.idTramite === servicio.idTramite);
      return {
        idTramite: servicio.idTramite,
        costo: servicio.costo !== previo?.costo ? servicio.costo : undefined,
        cuotaAdicional: servicio.cuotaAdicional !== previo?.cuotaAdicional ? servicio.cuotaAdicional : undefined,
        activo: servicio.activo !== previo?.activo ? servicio.activo : undefined
      };
    }).filter(p => p.costo !== undefined || p.cuotaAdicional !== undefined || p.activo !== undefined);
    // El estado se guarda por servicio. Una API anterior rechaza el null sin aplicar un bloqueo masivo.
    this.api.actualizarCategoria(c.idCategoria, this.sedeConfiguracion, { ...datos, activo: null, aplicarAgenda, preciosPorTramite }).subscribe({
      next: (res:any) => {
        if (!res?.horarioAplicado) {
          c.guardando = false;
          this.alertService.mostrarAlerta('Actualice la API', 'La API no confirmó el horario. Reinicie la versión actual y vuelva a guardar.', 'warning');
          this.cdr.detectChanges();
          return;
        }
        c.original = JSON.stringify(datos);
        c.guardando = false;
        this.cdr.detectChanges();
      },
      error: (err:any) => {
        c.guardando = false;
        this.alertService.mostrarAlerta('Error',this.extraerError(err,'No se pudo guardar la configuración.'),'error');
        this.cdr.detectChanges();
      }
    });
  }

  cargarReglasCalendario() {
    this.diasEnCurso?.unsubscribe();
    this.diasEnCurso = this.api.getReglasCalendario().subscribe({
      next: (res: any) => {
        this.diasInhabilesAdmin = res.diasInhabiles || [];
        this.paginaDias = this.vistaDias.pagina;
        this.cdr.detectChanges();
      }
    });
  }
  agregarDiaInhabil() {
    if (this.guardandoDia) return;
    const cierre = { ...this.nuevoDiaInhabil, motivo: this.nuevoDiaInhabil.motivo.trim() };
    if (!cierre.fecha || !cierre.motivo) {
      this.alertService.mostrarAlerta('Atención', 'Complete la fecha y el motivo.', 'warning');
      return;
    }

    const alcance = cierre.idSede === null ? 'en todas las sedes' : `solo en ${this.nombreSedeDia(cierre.idSede)}`;
    this.alertService.mostrarConfirmacion(
      'Confirme el bloqueo del día',
      `Se bloqueará el ${this.fechaParaReporte(cierre.fecha)} ${alcance}. Se cancelarán las citas futuras de ese día en el alcance elegido y se notificará por correo a las personas afectadas. Tendrán siete días hábiles para resolver su cita. ¿Desea continuar?`,
      () => {
        this.guardandoDia = true;
        this.api.agregarDiaInhabil(cierre).subscribe({
          next: res => {
            this.guardandoDia = false;
            this.alertService.mostrarAlerta('Día bloqueado', res.mensaje, 'success');
            this.nuevoDiaInhabil = { fecha: '', motivo: '', idSede: null };
            this.cargarReglasCalendario();
            this.cdr.markForCheck();
          },
          error: err => {
            this.guardandoDia = false;
            this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo bloquear el día.'), 'error');
            this.cdr.markForCheck();
          }
        });
      }
    );
  }
  eliminarDiaInhabil(id: number) { this.api.eliminarDiaInhabil(id).subscribe({ next: (res: any) => { this.alertService.mostrarAlerta('Éxito', res.mensaje, 'success'); this.cargarReglasCalendario(); }, error: (err: any) => this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo eliminar el día.'), 'error') }); }

  cargarAccesosAdmin(paginaSolicitada: number = 1, silencioso = false) {
    this.cargandoAccesos = !silencioso;
    let urlParams = `?pagina=${paginaSolicitada}&page=${paginaSolicitada}&pageNumber=${paginaSolicitada}&registrosPorPagina=10&pageSize=10`;
    if (this.filtroSedeAccesos > 0) urlParams += `&idSede=${this.filtroSedeAccesos}`;
    if (this.textoBusquedaAccesos) urlParams += `&busqueda=${encodeURIComponent(this.textoBusquedaAccesos)}`;  
    urlParams += periodo(this.fechaAccesos, this.hasta) + '&estado=' + this.tipoFiltro;
    this.listado?.unsubscribe();
    this.listado = this.api.getAccesos(urlParams).subscribe({
      next: (res: any) => {
        this.registroAccesos = res.datos || res.data || res || [];
        this.paginaActualAccesos = Number(res.paginaActual || paginaSolicitada);
        this.totalPaginasAccesos = Number(res.totalPaginas || 1);
        this.cargandoAccesos = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => { this.cargandoAccesos = false; this.cdr.detectChanges(); }
    });
  }

  cerrarSesionRemota(idAcceso: number) {
    this.alertService.mostrarConfirmacion('Forzar Cierre de Sesión', '¿Está seguro de cerrar la sesión?', () => {
        this.api.cerrarSesionRemota(idAcceso).subscribe({
          next: (res: any) => {
            this.alertService.mostrarAlerta('Éxito', res.mensaje || 'Sesión cerrada.', 'success');
            if (this.usuarioSesion && Number(this.usuarioSesion.idAcceso) === Number(idAcceso)) { setTimeout(() => this.limpiarRastrosDeSesion(), 1500); } else { this.cargarAccesosAdmin(this.paginaActualAccesos); }
          },
          error: (err: any) => this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo cerrar la sesión.'), 'error')
        });
      });
  }

  descargarPDFAccesos([a,b]:string[]) {
    let urlParams = '?page=1&pageSize=250';
    if (this.filtroSedeAccesos > 0) urlParams += `&idSede=${this.filtroSedeAccesos}`;
    if (this.textoBusquedaAccesos.trim()) urlParams += `&busqueda=${encodeURIComponent(this.textoBusquedaAccesos.trim())}`;
    urlParams += periodo(a, b) + '&estado=' + this.tipoFiltro;
    todasLasPaginas(p => this.api.getAccesos(urlParams.replace('?page=1', '?page=' + p))).subscribe({
      next: accesos => {
        if (accesos.length === 0) {
          this.alertService.mostrarAlerta('Aviso', 'No hay registros para exportar.', 'warning');
          return;
        }

        const sedeFiltro = this.filtroSedeAccesos > 0
          ? (this.sedes.find(s => Number(s.idSede) === Number(this.filtroSedeAccesos))?.nombre || `Sede ${this.filtroSedeAccesos}`)
          : 'Todas las sedes';
        const filtros = [`Sede: ${sedeFiltro}`];
        if (this.textoBusquedaAccesos.trim()) filtros.push(`Búsqueda: ${this.textoBusquedaAccesos.trim()}`);
        if (this.tipoFiltro) filtros.push(`Sesión: ${this.tipoFiltro}`);
        filtros.push(`Desde ${this.fechaParaReporte(a) || 'el inicio'} hasta ${this.fechaParaReporte(b) || 'la última fecha'}`);
        const filas = accesos.map((acceso: any) => {
          const formato: Intl.DateTimeFormatOptions = { timeZone: 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short' };
          return [
            acceso.idAcceso,
            acceso.username,
            acceso.fechaLogin ? new Date(acceso.fechaLogin).toLocaleString('es-MX', formato) : '—',
            acceso.fechaLogout ? new Date(acceso.fechaLogout).toLocaleString('es-MX', formato) : 'En línea'
          ];
        });
        this.generarReporteInstitucional('Registro Histórico de Accesos', filtros, ['ID sesión', 'Usuario', 'Inicio', 'Cierre'], filas, 'Reporte_Accesos');
      },
      error: (err: any) => this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudieron obtener los datos para el PDF.'), 'error')
    });
  }

  cargarMisPeticiones(silencioso = false) {
    if (!this.usuarioSesion?.username) return;
    this.consultaPeticiones?.unsubscribe();
    this.consultaPeticiones = this.api.getMisPeticiones(this.usuarioSesion.username).subscribe({
      next: (res: any) => {
        const unicas = (res || []).filter((v: any, i: number, a: any[]) => a.findIndex((t: any) => t.idPeticion === v.idPeticion) === i);
        this.misPeticiones = unicas;
        this.notificacionesNuevas = unicas.filter((p: any) => p.estatus === 'RESUELTA' && !p.leido).length;
        this.cdr.detectChanges();
      },
      error: () => { if (!silencioso) this.alertService.mostrarAlerta('Error', 'No se pudieron cargar tus notificaciones.', 'error'); }
    });
  }

  abrirBandeja() {
    this.mostrarBandeja = true;
    this.cargarMisPeticiones();
  }
  cerrarBandeja() {
    this.mostrarBandeja = false;
    if (this.usuarioSesion?.username) {
      this.api.marcarLeidasUsuario(this.usuarioSesion.username).subscribe({
        next: () => { this.notificacionesNuevas = 0; this.cdr.detectChanges(); }
      });
    }
  }

  private widgetSoporte: number | null = null;
  enviandoPeticion = false;

  abrirModalPeticion() {
    this.mostrarModalPeticion = true;
    setTimeout(() => {
      const elemento = document.getElementById('recaptcha-soporte');
      if (typeof grecaptcha !== 'undefined' && elemento && !elemento.hasChildNodes()) {
        this.widgetSoporte = grecaptcha.render(elemento, {
          sitekey: environment.recaptchaSiteKey,
          size: (elemento.closest('.modal-body')?.clientWidth ?? 0) < 355 ? 'compact' : 'normal'
        });
      }
    }, 100);
  }

  cerrarModalPeticion() {
    if (this.enviandoPeticion) return;
    this.widgetSoporte = null;
    this.mostrarModalPeticion = false;
    this.nuevaPeticion = { tipo: 'SOPORTE TÉCNICO', descripcion: '' };
    this.cdr.detectChanges();
  }

  enviarPeticion() {
    if (this.enviandoPeticion) return;

    const descripcion = this.nuevaPeticion.descripcion.trim();
    if (!descripcion) {
      this.alertService.mostrarAlerta('Atención', 'Describe tu petición antes de enviarla.', 'warning');
      return;
    }

    const token = typeof grecaptcha !== 'undefined' && this.widgetSoporte !== null
      ? grecaptcha.getResponse(this.widgetSoporte) : null;
    if (!token) {
      this.alertService.mostrarAlerta('Atención', 'Marca la casilla de seguridad reCAPTCHA.', 'warning');
      return;
    }

    this.enviandoPeticion = true;
    this.api.enviarPeticion({ tipo: this.nuevaPeticion.tipo, descripcion }, token).subscribe({
      next: res => {
        this.enviandoPeticion = false;
        this.cerrarModalPeticion();
        this.alertService.mostrarAlerta('Petición enviada', res.mensaje, 'success');
      },
      error: err => {
        this.enviandoPeticion = false;
        if (err.status === 409) {
          this.cerrarModalPeticion();
          this.alertService.mostrarAlerta('Petición pendiente', err.error?.mensaje || 'Espera a que se resuelva tu petición anterior.', 'warning');
          return;
        }
        if (typeof grecaptcha !== 'undefined' && this.widgetSoporte !== null) grecaptcha.reset(this.widgetSoporte);
        this.alertService.mostrarAlerta('Error', err.error?.mensaje || 'No se pudo enviar la petición.', 'error');
        this.cdr.detectChanges();
      }
    });
  }

  // === MÉTODOS DEL PANEL ANTI-COYOTES E IPs ===
  limpiarFiltrosIps() {
    this.busquedaIp = this.busquedaIpAplicada = '';
    this.filtroSedeIps = 0;
    this.umbralSospechaIps = 2;
    this.vistaIps = 'sospechosas';
  }

  aplicarFiltrosIps(mostrarSpinner = true) {
    this.paginaIps = 1;
    this.cargarPanelIps(mostrarSpinner);
  }

  cargarPanelIps(mostrarSpinner: boolean = true) {
    if (this.usuarioSesion?.rol !== 'Super Administrador') return;
    if (mostrarSpinner) this.cargandoIps = true;
    this.consultaIps?.unsubscribe();
    this.consultaIps = this.api.getPanelIps({
      desde: this.ipDesde, hasta: this.ipHasta,
      idSede: Number(this.filtroSedeIps || 0),
      busquedaIp: this.busquedaIpAplicada,
      vista: this.vistaIps,
      umbral: Number(this.umbralSospechaIps || 2)
    }).subscribe({
      next: (res: any) => {
        this.ipsResumen = res?.resumenTiempoReal || this.ipsResumen;
        this.listaIps = res?.ips || [];
        this.listaIpsBloqueadas = res?.bloqueadas || [];
        this.paginaIps = this.vistaIpsPaginada.pagina;
        this.cargandoIps = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.cargandoIps = false;
        if (mostrarSpinner) {
          this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo cargar el monitoreo de IPs.'), 'error');
        }
        this.cdr.detectChanges();
      }
    });
  }

  cambiarVistaIps(nuevaVista: 'sospechosas' | 'bloqueadas' | 'todas') {
    this.vistaIps = nuevaVista;
    this.aplicarFiltrosIps();
  }

  buscarHistorialPorInput() {
    const ip = (this.busquedaIp || '').trim();
    this.busquedaIpAplicada = ip;
    this.aplicarFiltrosIps(!ip);
    // Si escribió una IP completa (IPv4 o IPv6), también abrimos su historial directo
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(ip) || ip.includes(':')) {
      this.verHistorialIp(ip);
    }
  }

  verHistorialIp(ip: string, silencioso = false) {
    const ipLimpia = (ip || '').trim();
    if (!ipLimpia) return;
    this.mostrarModalHistorialIp = true;
    if (!silencioso) {
      if (this.historialIpActual?.ipOrigen !== ipLimpia) this.paginaCitasIp = this.paginaBloqueosIp = 1;
      this.cargandoHistorialIp = true;
      this.historialIpActual = null;
      this.idSedeBloqueoHistorial = Number(this.filtroSedeIps || 0);
    }
    this.detalle?.unsubscribe();
    this.detalle = this.api.getHistorialIp(ipLimpia, Number(this.filtroSedeIps || 0), this.ipDesde, this.ipHasta).subscribe({
      next: (res: any) => {
        this.historialIpActual = res;
        this.paginaCitasIp = this.vistaCitasIp.pagina;
        this.paginaBloqueosIp = this.vistaBloqueosIp.pagina;
        this.cargandoHistorialIp = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        if (silencioso) return;
        this.cargandoHistorialIp = false;
        this.mostrarModalHistorialIp = false;
        this.alertService.mostrarAlerta('Atención', this.extraerError(err, 'No se pudo consultar el historial de esa IP.'), 'warning');
        this.cdr.detectChanges();
      }
    });
  }

  cerrarModalHistorialIp() {
    this.detalle?.unsubscribe();
    this.mostrarModalHistorialIp = false;
    this.historialIpActual = null;
  }

  abrirModalBloqueoIp(ipInicial: string = '') {
    this.bloqueoForm = {
      ipOrigen: (ipInicial || this.busquedaIp || '').trim(),
      idSede: Number(this.filtroSedeIps || 0),
      motivo: 'Posible gestor externo / cibercafé acaparando citas'
    };
    this.mostrarModalBloqueoIp = true;
  }

  confirmarBloqueoIpModal() {
    const ip = (this.bloqueoForm.ipOrigen || '').trim();
    if (!ip) {
      this.alertService.mostrarAlerta('Atención', 'Escriba la dirección IP que desea bloquear.', 'warning');
      return;
    }
    this.procesandoBloqueoIp = true;
    this.api.bloquearIp({
      ipOrigen: ip,
      idSede: Number(this.bloqueoForm.idSede || 0) || null,
      motivo: (this.bloqueoForm.motivo || '').trim()
    }).subscribe({
      next: (res: any) => {
        this.procesandoBloqueoIp = false;
        this.mostrarModalBloqueoIp = false;
        this.alertService.mostrarAlerta('IP Bloqueada (24h)', res.mensaje || 'IP bloqueada correctamente.', 'success');
        this.cargarPanelIps(false);
        if (this.mostrarModalHistorialIp && this.historialIpActual?.ipOrigen === ip) {
          this.verHistorialIp(ip);
        }
      },
      error: (err: any) => {
        this.procesandoBloqueoIp = false;
        this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo bloquear la IP.'), 'error');
      }
    });
  }

  bloquearIpDesdeHistorial() {
    const ip = this.historialIpActual?.ipOrigen;
    if (!ip) return;
    this.procesandoBloqueoIp = true;
    this.api.bloquearIp({
      ipOrigen: ip,
      idSede: Number(this.idSedeBloqueoHistorial || 0) || null,
      motivo: (this.motivoBloqueoHistorial || '').trim()
    }).subscribe({
      next: (res: any) => {
        this.procesandoBloqueoIp = false;
        this.alertService.mostrarAlerta('IP Bloqueada (24h)', res.mensaje || 'IP bloqueada por 24 horas.', 'success');
        this.cargarPanelIps(false);
        this.verHistorialIp(ip);
      },
      error: (err: any) => {
        this.procesandoBloqueoIp = false;
        this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo bloquear la IP.'), 'error');
      }
    });
  }

  desbloquearIp(idBloqueo: number, ipOrigen: string) {
    this.alertService.mostrarConfirmacion(
      'Desbloquear Dirección IP',
      `¿Desea retirar el bloqueo temporal de la IP ${ipOrigen}? Podrá volver a agendar citas de inmediato.`,
      () => this.api.desbloquearIp(idBloqueo).subscribe({
        next: (res: any) => {
          this.alertService.mostrarAlerta('IP Desbloqueada', res.mensaje || 'Bloqueo retirado.', 'success');
          this.cargarPanelIps(false);
          if (this.mostrarModalHistorialIp && this.historialIpActual?.ipOrigen === ipOrigen) {
            this.verHistorialIp(ipOrigen);
          }
        },
        error: (err: any) => this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo desbloquear la IP.'), 'error')
      })
    );
  }

  descargarPDFIps() {
    const esBloqueadas = this.vistaIps === 'bloqueadas';
    const registros = esBloqueadas ? this.listaIpsBloqueadas : this.listaIps;
    if (!registros || registros.length === 0) {
      this.alertService.mostrarAlerta('Aviso', 'No hay registros de IPs para exportar con los filtros actuales.', 'warning');
      return;
    }

    const documento = new jsPDF();
    const imagen = new Image();
    imagen.src = 'images/Sin_titulo.png';

    const sedeFiltro = Number(this.filtroSedeIps) > 0
      ? (this.sedes.find(s => Number(s.idSede) === Number(this.filtroSedeIps))?.nombre || `Sede ${this.filtroSedeIps}`)
      : 'Todas las sedes';

    const generarTabla = (inicioY: number) => {
      documento.setFontSize(13);
      documento.setTextColor(5, 90, 28);
      documento.setFont('helvetica', 'bold');
      documento.text(
        esBloqueadas ? 'Reporte de IPs Bloqueadas (Baneo Temporal 24h)' : 'Reporte de Monitoreo Anti-Coyotes y Control de IPs',
        14,
        inicioY
      );

      documento.setFontSize(9);
      documento.setFont('helvetica', 'normal');
      documento.setTextColor(80, 80, 80);
      let y = inicioY + 6;
      documento.text(`Generado el: ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })} por ${this.usuarioSesion?.username || 'Super Admin'}`, 14, y);
      y += 5;
      const filtros = ['Periodo: ' + (this.ipDesde || 'inicio') + ' a ' + (this.ipHasta || 'sin fin'), `Sede: ${sedeFiltro}`, `Vista: ${this.vistaIps.toUpperCase()}`];
      if (!esBloqueadas) filtros.push(`Umbral sospecha: ${this.umbralSospechaIps}+ citas activas`);
      if (this.busquedaIpAplicada) filtros.push(`IP buscada: ${this.busquedaIpAplicada}`);
      documento.setFont('helvetica', 'bold');
      const lineas = documento.splitTextToSize(`Filtros aplicados: ${filtros.join(' · ')}`, documento.internal.pageSize.getWidth()-28);
      documento.text(lineas, 14, y);
      y += 5*lineas.length;

      if (esBloqueadas) {
        const filas = this.listaIpsBloqueadas.map((b: any) => [
          b.ipOrigen,
          b.sedeNombre,
          b.motivo,
          b.bloqueadoPor,
          b.fechaBloqueo ? new Date(b.fechaBloqueo).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—',
          b.tiempoRestanteTexto
        ]);
        autoTable(documento, {
          head: [['Dirección IP', 'Alcance / Sede', 'Motivo', 'Bloqueó', 'Fecha Bloqueo', 'Expira en']],
          body: filas,
          startY: y,
          theme: 'grid',
          headStyles: { fillColor: [230, 0, 100], textColor: 255 },
          styles: { fontSize: 7.5, cellPadding: 2 }
        });
      } else {
        const filas = this.listaIps.map((item: any) => [
          item.ipOrigen,
          item.estaBloqueada ? 'BLOQUEADA 24H' : (item.esSospechosa ? 'SOSPECHOSA' : 'NORMAL'),
          `${item.citasActivas} act / ${item.citasTotales} tot`,
          `${item.telefonosDistintos} tel / ${item.correosDistintos} corr / ${item.curpsDistintas} CURP`,
          item.citasNoAsistio,
          item.sedesNombres || '—',
          `${item.ultimoNavegador} / ${item.ultimoSistemaOperativo}`
        ]);
        autoTable(documento, {
          head: [['IP Origen', 'Estado', 'Citas (Act/Tot)', 'Identidades Distintas', 'Inasist.', 'Sedes', 'Último Equipo']],
          body: filas,
          startY: y,
          theme: 'grid',
          headStyles: { fillColor: [5, 90, 28], textColor: 255 },
          styles: { fontSize: 7.5, cellPadding: 2 }
        });
      }

      documento.save(`Reporte_Control_IPs_${Date.now()}.pdf`);
    };

    imagen.onload = () => {
      documento.addImage(imagen, 'PNG', 15, 10, 180, 25);
      generarTabla(45);
    };
    imagen.onerror = () => {
      documento.setFontSize(16);
      documento.setTextColor(5, 90, 28);
      documento.text('Registro Civil del Estado de San Luis Potosí', 14, 15);
      generarTabla(25);
    };
  }

  descargarPDFHistorialIp() {
    const data = this.historialIpActual;
    if (!data) return;

    const documento = new jsPDF();
    const imagen = new Image();
    imagen.src = 'images/Sin_titulo.png';

    const sedeFiltro = Number(this.filtroSedeIps) > 0
      ? (this.sedes.find(s => Number(s.idSede) === Number(this.filtroSedeIps))?.nombre || `Sede ${this.filtroSedeIps}`)
      : 'Todas las sedes';

    const generar = (inicioY: number) => {
      documento.setFontSize(13);
      documento.setTextColor(5, 90, 28);
      documento.setFont('helvetica', 'bold');
      documento.text(`Historial Detallado de Dirección IP: ${data.ipOrigen}`, 14, inicioY);

      documento.setFontSize(9);
      documento.setFont('helvetica', 'normal');
      documento.setTextColor(80, 80, 80);
      let y = inicioY + 6;
      documento.text(`Generado el: ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })} por ${this.usuarioSesion?.username || 'Super Admin'} | Sede: ${sedeFiltro}`, 14, y);
      y += 5;
      documento.text('Periodo: ' + (this.ipDesde || 'sin inicio') + ' a ' + (this.ipHasta || 'sin fin'),14,y);
      y += 5;
      const r = data.resumen || {};
      documento.setFont('helvetica', 'bold');
      documento.text(`Resumen: ${r.citasActivas || 0} citas activas | ${r.totalCitas || 0} totales | ${r.citasNoAsistio || 0} inasistencias | ${r.telefonosDistintos || 0} teléfonos | ${r.correosDistintos || 0} correos`, 14, y);
      y += 5;
      if (data.bloqueoActivo) {
        documento.setTextColor(230, 0, 100);
        documento.text(`BLOQUEO ACTIVO (Expira en ${data.bloqueoActivo.tiempoRestanteTexto}): ${data.bloqueoActivo.motivo}`, 14, y);
        y += 5;
      }
      y += 2;

      const filas = (data.citas || []).map((c: any) => [
        c.folio,
        c.fechaHoraInicio ? new Date(c.fechaHoraInicio).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—',
        c.estatus,
        c.ciudadano || c.curp,
        c.telefono || '—',
        c.correo || '—',
        c.tramite,
        c.sede
      ]);

      autoTable(documento, {
        head: [['Folio', 'Fecha Cita', 'Estatus', 'Ciudadano / CURP', 'Teléfono', 'Correo', 'Trámite', 'Sede']],
        body: filas.length ? filas : [['—', 'Sin citas registradas', '—', '—', '—', '—', '—', '—']],
        startY: y,
        theme: 'grid',
        headStyles: { fillColor: [5, 90, 28], textColor: 255 },
        styles: { fontSize: 7, cellPadding: 2 }
      });

      documento.save(`Historial_IP_${data.ipOrigen.replace(/[:.]/g, '_')}_${Date.now()}.pdf`);
    };

    imagen.onload = () => {
      documento.addImage(imagen, 'PNG', 15, 10, 180, 25);
      generar(45);
    };
    imagen.onerror = () => {
      documento.setFontSize(16);
      documento.setTextColor(5, 90, 28);
      documento.text('Registro Civil del Estado de San Luis Potosí', 14, 15);
      generar(25);
    };
  }
}
