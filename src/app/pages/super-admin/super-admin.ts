import {PdfComponent,PeriodoComponent} from '../../periodo';
import { coincide, enPeriodo, periodo, todasLasPaginas } from '../../filtros';
import { HostListener } from '@angular/core';
import { Component, inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ApiService } from '../../api.service';
import { AlertService } from '../../alert.service';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { environment } from '../../../environments/environment';
import { PHONE_COUNTRY_CODES, formatPhoneForApi, maxNationalPhoneDigits, parsePhoneForEditor } from '../../phone-utils';
import { ordenarSedesParaMostrar } from '../../sede-utils';

declare var grecaptcha: any;

@Component({
  selector: 'app-super-admin',
  standalone: true,
  imports: [PdfComponent,PeriodoComponent, CommonModule, FormsModule, RouterModule],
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
  nuevoUsuario = { username: '', password: '', nombreCompleto: '', idRol: 2, idSede: 1 };
  mostrarPasswordNuevoUsuario = false;
  registroAccesos: any[] = [];
  filtroSedeAccesos = 0;
  fechaAccesos: string = '';
  textoBusquedaAccesos: string = '';
  cargandoAccesos: boolean = false;
  paginaActualAccesos: number = 1;
  totalPaginasAccesos: number = 1;
  arregloPaginas: number[] = [];
  diasInhabilesAdmin: any[] = [];
  nuevoDiaInhabil: any = { fecha: '', motivo: '' };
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
  nuevaPeticion = { username: '', tipo: 'SOPORTE TÉCNICO', descripcion: '' };
  peticionDesdeLogin: boolean = false;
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
  diaDesde = ''; diaHasta = ''; motivoFiltro = '';
  get personalVisible() {
    return this.usuariosSistema.filter(u => (!this.sedePersonal || Number(u.idSede) === Number(this.sedePersonal))
      && (!this.rolPersonal || u.rol === this.rolPersonal)
      && (!this.estadoPersonal || Boolean(u.activo) === (this.estadoPersonal === 'activo'))
      && coincide(this.personal, u.nombreCompleto, u.username, u.rol));
  }
  get diasVisibles() {
    return this.diasInhabilesAdmin.filter(d => enPeriodo(d.fecha, this.diaDesde, this.diaHasta) && coincide(this.motivoFiltro,d.motivo));
  }
  tipoFiltro = '';
  hasta = '';
  private listado?: import('rxjs').Subscription;
  imagen=''; vista=''; avisos:any[]=[]; publicando=false; lista=false;
  cargarAvisos(){
    this.api.avisos().subscribe({next:items=>{this.avisos=items;this.cdr.detectChanges()},
      error:()=>this.alertService.mostrarAlerta('Avisos','No se pudieron consultar los avisos.','error')});
  }
  archivo(e:Event){
    const input=e.target as HTMLInputElement,file=input.files?.[0];input.value='';
    if(!file)return;
    if(!['image/png','image/jpeg'].includes(file.type)||file.size>3145728){
      this.alertService.mostrarAlerta('Revisa la imagen','Selecciona un PNG o JPG de hasta 3 MB.','warning');return;
    }
    const lector=new FileReader();
    lector.onerror=()=>this.alertService.mostrarAlerta('Imagen no disponible','No se pudo leer el archivo.','error');
    lector.onload=()=>{this.imagen='';this.lista=false;this.vista=String(lector.result);this.cdr.detectChanges()};
    lector.readAsDataURL(file);
  }
  publicar(id?:number){
    const retirar=id!==undefined, imagen=this.vista;
    if(this.publicando||(!retirar&&!this.lista))return;
    this.alertService.mostrarConfirmacion(retirar?'¿Retirar este aviso?':'¿Publicar este aviso?',
      retirar?'Solo este aviso dejará de mostrarse en el portal.':'La imagen aparecerá al inicio del carrusel junto con los avisos publicados.',()=>{
      this.publicando=true;
      this.api.publicar(retirar?'':imagen,retirar,id).subscribe({
        next:()=>{
          if(!retirar){this.imagen=this.vista='';this.lista=false}
          this.publicando=false;this.cargarAvisos();
          this.alertService.mostrarAlerta(retirar?'Aviso retirado':'Aviso publicado','El carrusel del portal se actualizó.','success');
        },
        error:()=>{this.publicando=false;this.cdr.detectChanges();this.alertService.mostrarAlerta('No se guardó el cambio','Revisa la imagen y vuelve a intentarlo.','error')}
      });
    });
  }
  pdfDias() {
    const filas = this.diasVisibles
      .map(dia => [String(dia.fecha).slice(0, 10), dia.motivo ?? ''])
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([fecha, motivo]) => [this.fechaParaReporte(fecha), motivo]);
    if (!filas.length) {
      this.alertService.mostrarAlerta('Sin resultados', 'No hay días inhábiles para los filtros seleccionados.', 'warning');
      return;
    }

    const filtros = [`Desde ${this.fechaParaReporte(this.diaDesde) || 'el inicio'} hasta ${this.fechaParaReporte(this.diaHasta) || 'la última fecha'}`];
    if (this.motivoFiltro.trim()) filtros.push(`Motivo: ${this.motivoFiltro.trim()}`);
    this.generarReporteInstitucional('Días inhábiles', filtros, ['Fecha', 'Motivo'], filas, 'Dias_inhabiles');
  }

  private fechaParaReporte(fecha: string) {
    return fecha ? fecha.split('-').reverse().join('/') : '';
  }

  private generarReporteInstitucional(titulo: string, filtros: string[], encabezados: string[],
    filas: (string | number)[][], archivo: string) {
    const documento = new jsPDF();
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
      const sede = documento.splitTextToSize(`Sede operativa del usuario: ${this.usuarioSesion?.sede || 'Global'}`, 180);
      documento.text(sede, 14, inicioY + 11);
      const posicionY = inicioY + 11 + sede.length * 5;
      const lineasFiltro = documento.splitTextToSize(`Filtros aplicados: ${filtros.join(' · ')}`, 180);
      documento.setFont('helvetica', 'bold');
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
      documento.addImage(imagen, 'PNG', 15, 10, 180, 25);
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
        if (!this.hayPendientes && this.agenda?.closed) this.cargarTramitesAdmin(true);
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
  cargarSedes() { this.api.getSedes().subscribe({ next: (datos: any) => { this.sedes = ordenarSedesParaMostrar(datos); if (!this.sedeConfiguracion && this.sedes.length) this.sedeConfiguracion = Number(this.sedes[0].idSede); this.cargarTramitesAdmin(); this.cdr.detectChanges(); } }); }
  cargarUsuariosAdmin() { this.personalEnCurso?.unsubscribe(); this.personalEnCurso = this.api.getUsuarios().subscribe({ next: (res: any) => { this.usuariosSistema = res; this.cdr.detectChanges(); } }); }
  cargarRoles() { this.api.getRoles().subscribe({ next: (res: any) => { this.rolesDisponibles = res; const ventanilla = res.find((rol: any) => rol.nombreRol === 'Ventanilla'); if (ventanilla) this.nuevoUsuario.idRol = ventanilla.idRol; this.cdr.detectChanges(); } }); }
  rolPredeterminado(): number { return Number(this.rolesDisponibles.find((rol: any) => rol.nombreRol === 'Ventanilla')?.idRol ?? this.rolesDisponibles[0]?.idRol ?? 2); }

  crearUsuario() {
    this.nuevoUsuario.username = this.nuevoUsuario.username.trim();
    this.nuevoUsuario.nombreCompleto = this.nuevoUsuario.nombreCompleto.trim();
    if (!this.nuevoUsuario.username || !this.nuevoUsuario.password || !this.nuevoUsuario.nombreCompleto) { this.alertService.mostrarAlerta('Atención', 'Completa el nombre, usuario y contraseña temporal.', 'warning'); return; }
    if (!/^(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{6,}$/.test(this.nuevoUsuario.password)) { this.alertService.mostrarAlerta('Contraseña inválida', 'Usa al menos 6 caracteres, una mayúscula, un número y un carácter especial.', 'warning'); return; }
    const payloadSeguro = { ...this.nuevoUsuario, idRol: Number(this.nuevoUsuario.idRol), idSede: Number(this.nuevoUsuario.idSede) };
    this.api.crearUsuario(payloadSeguro).subscribe({ next: (res: any) => { this.alertService.mostrarAlerta('Éxito', res.mensaje || 'Usuario creado correctamente.', 'success'); this.nuevoUsuario = { username: '', password: '', nombreCompleto: '', idRol: this.rolPredeterminado(), idSede: 1 }; this.cargarUsuariosAdmin(); }, error: (err: any) => this.alertService.mostrarAlerta('Error', this.extraerError(err, 'Error al crear el usuario.'), 'error') });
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
        if (carga !== this.cargaAgenda || (silencioso && this.hayPendientes)) return;
        this.categoriasAdmin = datos.filter((c:any) => c.tramites?.length).map((c:any) => {
          const t = c.tramites[0];
          const fila = {
            idCategoria: c.idCategoria, nombreCategoria: c.nombreCategoria,
            costo: t.costo, duracionMinutos: t.duracionMinutos, limiteDiarioSede: t.limiteDiarioSede,
            activo: c.tramites.some((x:any) => x.activo),
            fechaInicio: t.fechaInicioPermitida?.slice(0,10) || '', fechaFin: t.fechaFinPermitida?.slice(0,10) || '',
            horaInicio: t.horaApertura?.slice(0,5) || '', horaFin: t.horaCierre?.slice(0,5) || ''
          };
          return {...fila, original: JSON.stringify(this.datosAgenda(fila))};
        });
        this.cdr.detectChanges();
      },
      error: () => !silencioso && this.alertService.mostrarAlerta('Error','No se pudo cargar la agenda de la sede.', 'error')
    });
  }

  private datosAgenda(c:any) {
    return {
      duracionMinutos: Number(c.duracionMinutos), costo: c.costo, activo: c.activo,
      limiteDiario: c.limiteDiarioSede, fechaInicio: c.fechaInicio || null, fechaFin: c.fechaFin || null,
      horaApertura: c.horaInicio ? c.horaInicio + ':00' : null,
      horaCierre: c.horaFin ? c.horaFin + ':00' : null
    };
  }

  @HostListener('window:beforeunload', ['$event'])
  avisarSalida(event: BeforeUnloadEvent) {
    if (this.hayPendientes) { event.preventDefault(); event.returnValue = true; }
  }

  capacidad(c:any) {
    if (!c.horaInicio || !c.horaFin || !Number(c.duracionMinutos)) return null;
    const minutos = (hora:string) => Number(hora.slice(0,2))*60 + Number(hora.slice(3));
    const disponibles = Math.floor((minutos(c.horaFin)-minutos(c.horaInicio))/Number(c.duracionMinutos));
    return Math.max(0, Math.min(disponibles, Number(c.limiteDiarioSede)));
  }

  descartar(c:any) {
    const d = JSON.parse(c.original);
    Object.assign(c, { costo:d.costo, activo:d.activo, duracionMinutos:d.duracionMinutos,
      limiteDiarioSede:d.limiteDiario, fechaInicio:d.fechaInicio || '', fechaFin:d.fechaFin || '',
      horaInicio:d.horaApertura?.slice(0,5) || '', horaFin:d.horaCierre?.slice(0,5) || '' });
  }

  pendiente(c:any) { return c.original !== JSON.stringify(this.datosAgenda(c)); }
  get hayPendientes() { return this.categoriasAdmin.some(c => this.pendiente(c)); }

  actualizarCategoria(c:any) {
    const datos = this.datosAgenda(c);
    if (c.guardando || !this.pendiente(c)) return;
    if (!Number.isInteger(datos.limiteDiario) || datos.limiteDiario < 0 || datos.costo == null || datos.costo < 0 ||
        (!!c.horaInicio !== !!c.horaFin) || (c.horaInicio && c.horaInicio >= c.horaFin) ||
        (c.fechaInicio && c.fechaFin && c.fechaInicio > c.fechaFin)) {
      this.alertService.mostrarAlerta('Revise la configuración','Verifique fechas, horas, precio y límite diario entero desde cero.', 'warning');
      return;
    }
    c.guardando = true;
    this.api.actualizarCategoria(c.idCategoria, this.sedeConfiguracion, datos).subscribe({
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

  cargarReglasCalendario() { this.diasEnCurso?.unsubscribe(); this.diasEnCurso = this.api.getReglasCalendario().subscribe({ next: (res: any) => { this.diasInhabilesAdmin = res.diasInhabiles || []; this.cdr.detectChanges(); } }); }
  agregarDiaInhabil() {
    if (!this.nuevoDiaInhabil.fecha || !this.nuevoDiaInhabil.motivo) {
      this.alertService.mostrarAlerta('Atención', 'Complete la fecha y el motivo.', 'warning');
      return;
    }

    const fecha = this.nuevoDiaInhabil.fecha;
    this.alertService.mostrarConfirmacion(
      'Confirme el bloqueo del día',
      `Al bloquear el ${fecha}, se cancelarán las citas futuras de esa fecha sin sancionar a las personas y se les enviará un correo. Tendrán 7 días hábiles para reagendar, cancelar o solicitar que se respete su turno presencial en la sede. ¿Desea continuar?`,
      () => this.api.agregarDiaInhabil(this.nuevoDiaInhabil).subscribe({
        next: () => {
          this.alertService.mostrarAlerta('Día bloqueado', 'La fecha quedó bloqueada correctamente.', 'success');
          this.nuevoDiaInhabil = { fecha: '', motivo: '' };
          this.cargarReglasCalendario();
        },
        error: (err: any) => this.alertService.mostrarAlerta('Error', this.extraerError(err, 'No se pudo bloquear el día.'), 'error')
      })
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
        this.arregloPaginas = Array.from({ length: this.totalPaginasAccesos }, (_, i) => i + 1);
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

  abrirModalPeticion(desdeLogin: boolean) {
    this.peticionDesdeLogin = desdeLogin; this.nuevaPeticion.username = this.usuarioSesion?.username || ''; this.mostrarModalPeticion = true;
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
    this.widgetSoporte = null;
    this.mostrarModalPeticion = false;
    this.nuevaPeticion = { username: '', tipo: 'SOPORTE TÉCNICO', descripcion: '' };
    this.cdr.detectChanges();
  }

  enviarPeticion() {
    const token = typeof grecaptcha !== 'undefined' && this.widgetSoporte !== null
      ? grecaptcha.getResponse(this.widgetSoporte) : null;
    if (!token) { this.alertService.mostrarAlerta('Atención', 'Marque la casilla reCAPTCHA.', 'warning'); return; }
    if (!this.nuevaPeticion.username || !this.nuevaPeticion.descripcion) { this.alertService.mostrarAlerta('Atención', 'Llene todos los campos.', 'warning'); return; }

    this.api.enviarPeticion(this.nuevaPeticion, token).subscribe({
      next: (res: any) => {
        this.cerrarModalPeticion();
        this.alertService.mostrarAlerta('Éxito', res.mensaje || 'Su petición ha sido enviada.', 'success');
      },
      error: (err: any) => { this.alertService.mostrarAlerta('Error', err.error?.mensaje || 'No se pudo enviar.', 'error'); if (typeof grecaptcha !== 'undefined' && this.widgetSoporte !== null) grecaptcha.reset(this.widgetSoporte); }
    });
  }

  // === MÉTODOS DEL PANEL ANTI-COYOTES E IPs ===
  cargarPanelIps(mostrarSpinner: boolean = true) {
    if (this.usuarioSesion?.rol !== 'Super Administrador') return;
    if (mostrarSpinner) this.cargandoIps = true;
    this.consultaIps?.unsubscribe();
    this.consultaIps = this.api.getPanelIps({
      desde: this.ipDesde, hasta: this.ipHasta,
      idSede: Number(this.filtroSedeIps || 0),
      busquedaIp: this.busquedaIp,
      vista: this.vistaIps,
      umbral: Number(this.umbralSospechaIps || 2)
    }).subscribe({
      next: (res: any) => {
        this.ipsResumen = res?.resumenTiempoReal || this.ipsResumen;
        this.listaIps = res?.ips || [];
        this.listaIpsBloqueadas = res?.bloqueadas || [];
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
    this.cargarPanelIps(true);
  }

  buscarHistorialPorInput() {
    const ip = (this.busquedaIp || '').trim();
    if (!ip) {
      this.cargarPanelIps(true);
      return;
    }
    this.cargarPanelIps(false);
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
      this.cargandoHistorialIp = true;
      this.historialIpActual = null;
      this.idSedeBloqueoHistorial = Number(this.filtroSedeIps || 0);
    }
    this.detalle?.unsubscribe();
    this.detalle = this.api.getHistorialIp(ipLimpia, Number(this.filtroSedeIps || 0), this.ipDesde, this.ipHasta).subscribe({
      next: (res: any) => {
        this.historialIpActual = res;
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
      if (this.busquedaIp.trim()) filtros.push(`IP buscada: ${this.busquedaIp.trim()}`);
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
