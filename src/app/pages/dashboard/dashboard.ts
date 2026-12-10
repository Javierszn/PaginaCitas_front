import { ActualizarPanelComponent } from '../../actualizar-panel';
import {PdfComponent,PeriodoComponent} from '../../periodo';
import { coincide, enPeriodo, periodo, todasLasPaginas } from '../../filtros';
import { Component, inject, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ApiService } from '../../api.service';
import { AlertService } from '../../alert.service'; // NUEVO MENSAJERO
import { environment } from '../../../environments/environment';
import { PHONE_COUNTRY_CODES, formatPhoneForApi, maxNationalPhoneDigits, parsePhoneForEditor } from '../../phone-utils';
import { ID_OTROS_ESTADOS, ordenarSedesParaMostrar } from '../../sede-utils';
import { PaginacionComponent } from '../../paginacion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
declare var grecaptcha: any;

type EstatusPorConfirmar = 'CONFIRMADA' | 'ATENDIDA' | 'NO_ASISTIO';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [ActualizarPanelComponent, PdfComponent, PeriodoComponent, PaginacionComponent, CommonModule, FormsModule, RouterModule],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.css']
})
export class DashboardComponent implements OnInit {
  usuarioSesion: any = null;
  sedes: any[] = [];
  filtroSedeDashboard = 0;
  citasDiaOriginales: any[] = []; 
  citasDia: any[] = []; 
  tramitesUnicos: string[] = []; 
  filtroTramite: string = '';
  fechaDashboard: string = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
  tipoFiltro = '';
  hasta = this.fechaDashboard;
  incluirPendientes = false;
  textoBusquedaDashboard: string = '';
  private busquedaAplicada = '';
  cargandoCitasDashboard: boolean = false;
  paginaActualCitas: number = 1;
  totalPaginasCitas: number = 1;
  evitarBucleCitas: boolean = false;
  
  notificacionesNuevas: number = 0; 
  mostrarBandeja: boolean = false;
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

  private api = inject(ApiService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef); 
  private alertService = inject(AlertService); // INYECCIÓN

  actualizacionFallida = false;
  private consulta?: import('rxjs').Subscription;
  private refresco?: ReturnType<typeof setInterval>;
  ngOnDestroy() {
    clearInterval(this.refresco);
    this.consulta?.unsubscribe();
    this.consultaPeticiones?.unsubscribe();
  }

  ngOnInit() {
    const sessionUser = sessionStorage.getItem('usuarioRC');
    if (sessionUser) {
      this.usuarioSesion = JSON.parse(sessionUser);
      if (this.usuarioSesion.rol === 'Dirección') {
        this.router.navigate(['/admin/super']);
        return;
      }
      this.cargarCitasDashboard(1);
      this.refresco = setInterval(() => {
        if (document.hidden) return;
        if (!this.evitarBucleCitas) this.cargarCitasDashboard(this.paginaActualCitas, true);
        this.refrescarNotificaciones();
      }, 5000);

      if (this.usuarioSesion.rol === 'Super Administrador') {
        this.api.getSedes().subscribe({ next: (sedes: any) => { this.sedes = ordenarSedesParaMostrar(sedes).filter(sede => sede.idSede !== ID_OTROS_ESTADOS); this.filtroSedeDashboard = 0; this.cdr.detectChanges(); } });
      }
      this.refrescarNotificaciones();
    } else {
      this.router.navigate(['/login$&6']);
    }
  }
  
  cerrarSesion() {
    if(this.usuarioSesion?.idAcceso) { 
      this.api.logout(this.usuarioSesion.idAcceso).subscribe({
        next: () => this.limpiarRastrosDeSesion(), 
        error: () => this.limpiarRastrosDeSesion() 
      }); 
    } else {
      this.limpiarRastrosDeSesion();
    }
  }
  
  limpiarRastrosDeSesion() {
    sessionStorage.removeItem('usuarioRC'); 
    sessionStorage.removeItem('pasoRC'); 
    this.router.navigate(['/login$&6']); 
  }

  abrirMiCuenta() {
    this.correoPerfil = this.usuarioSesion?.correo || '';
    const telefono = parsePhoneForEditor(this.usuarioSesion?.telefono);
    this.ladaPerfil = telefono.codigo;
    this.telefonoPerfil = telefono.numero;
    this.mostrarMiCuenta = true;
  }

  guardarMiCuenta() {
    const correo = this.correoPerfil.trim();
    const telefonoLocal = this.telefonoPerfil.replace(/\D/g, '');
    const telefono = formatPhoneForApi(this.ladaPerfil, telefonoLocal);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) { this.alertService.mostrarAlerta('Correo inválido', 'Captura un correo electrónico válido.', 'warning'); return; }
    if (telefonoLocal.length < 7 || telefonoLocal.length > this.maximoTelefonoPerfil()) { this.alertService.mostrarAlerta('Teléfono inválido', `Captura un número de 7 a ${this.maximoTelefonoPerfil()} dígitos para la lada seleccionada.`, 'warning'); return; }
    this.guardandoPerfil = true;
    this.api.actualizarPerfil(this.usuarioSesion.idUsuario, { correo, telefono }).subscribe({
      next: (res: any) => { this.usuarioSesion.correo = res.correo || correo; this.usuarioSesion.telefono = res.telefono || telefono; sessionStorage.setItem('usuarioRC', JSON.stringify(this.usuarioSesion)); this.guardandoPerfil = false; this.mostrarMiCuenta = false; this.alertService.mostrarAlerta('Actualizado', res.mensaje || 'Tus datos de contacto se actualizaron.', 'success'); this.cdr.detectChanges(); },
      error: (err: any) => { this.guardandoPerfil = false; this.alertService.mostrarAlerta('Error', err.error?.mensaje || 'No se pudieron actualizar los datos.', 'error'); this.cdr.detectChanges(); }
    });
  }

  cargarCitasDashboard(paginaSolicitada: number = 1, silencioso = false) { 
    this.consulta?.unsubscribe();
    this.evitarBucleCitas = true;
    this.cargandoCitasDashboard = !silencioso;

    const queryParams = this.parametros(paginaSolicitada);
    const sedeConsulta = this.usuarioSesion.rol === 'Super Administrador' ? this.filtroSedeDashboard : this.usuarioSesion.idSede;
    this.consulta = this.api.getCitasPorSede(sedeConsulta, queryParams).subscribe({
      next: (res: any) => { 
        this.actualizacionFallida = false;
        const data = res.datos || []; 
        this.paginaActualCitas = res.paginaActual || 1;
        this.totalPaginasCitas = res.totalPaginas || 1;
        const tramites = [...new Set(data.map((c: any) => c.tramite))] as string[];
        this.citasDiaOriginales = data; 
        this.tramitesUnicos = res.tramites ?? tramites; 
        this.aplicarFiltroTramite(); 
        this.evitarBucleCitas = false; 
        this.cargandoCitasDashboard = false;
        this.cdr.detectChanges(); 
      }, 
      error: () => {
        this.evitarBucleCitas = false; 
        this.cargandoCitasDashboard = false;
        this.actualizacionFallida = true;
        if (!silencioso) this.alertService.mostrarAlerta('Error', 'No se pudieron cargar las citas.', 'error');
        this.cdr.detectChanges();
      } 
    }); 
  }

  parametros(pagina: number,a=this.fechaDashboard,b=this.hasta,registrosPorPagina=15) {
    return '?pagina=' + pagina + '&registrosPorPagina=' + registrosPorPagina + periodo(a,b)
      + '&busqueda=' + encodeURIComponent(this.busquedaAplicada)
      + '&estatus=' + this.tipoFiltro + '&tramite=' + encodeURIComponent(this.filtroTramite);
  }

  aplicarFiltroTramite() { 
    if (this.filtroTramite) { this.citasDia = this.citasDiaOriginales.filter(c => c.tramite === this.filtroTramite); } 
    else { this.citasDia = [...this.citasDiaOriginales]; } 
    this.cdr.detectChanges();
  }

  buscarCitas() {
    this.busquedaAplicada = this.textoBusquedaDashboard.trim();
    this.cargarCitasDashboard(1);
  }

  limpiarBusqueda() {
    this.textoBusquedaDashboard = this.busquedaAplicada = this.filtroTramite = this.tipoFiltro = '';
    this.filtroSedeDashboard = 0;
  }

  confirmarEstatusCita(cita: { folio: string; ciudadano?: string | null }, estatus: EstatusPorConfirmar) {
    const nombre = cita.ciudadano?.trim() || 'la persona sin nombre registrado';
    const referencia = `${nombre} (folio ${cita.folio})`;
    const mensajes = {
      CONFIRMADA: { titulo: 'Confirmar llegada', mensaje: `¿Confirmas la llegada de ${referencia}?` },
      ATENDIDA: { titulo: 'Marcar cita atendida', mensaje: `¿Deseas marcar como ATENDIDA la cita de ${referencia}?` },
      NO_ASISTIO: { titulo: 'Falta de Asistencia', mensaje: `¿Deseas marcar como NO ASISTIÓ la cita de ${referencia}? Esto aplicará una penalización de 1 semana.` }
    };
    const { titulo, mensaje } = mensajes[estatus];
    this.alertService.mostrarConfirmacion(titulo, mensaje, () => this.actualizarEstatusCita(cita.folio, estatus));
  }

  private actualizarEstatusCita(folio: string, nuevoEstatus: EstatusPorConfirmar) {
    this.api.actualizarEstatusCita(folio, { nuevoEstatus: nuevoEstatus, idUsuarioInterno: this.usuarioSesion.idUsuario }).subscribe({ 
      next: (res: any) => { 
        this.alertService.mostrarAlerta('Éxito', res.mensaje, 'success'); 
        this.cargarCitasDashboard(this.paginaActualCitas); 
      }, 
      error: err => this.alertService.mostrarAlerta('Error', err.error?.mensaje || 'Error al actualizar estatus.', 'error')
    }); 
  }
  
  irABitacora() { this.router.navigate(['/admin/bitacora']); } 
  irASuperAdmin() { this.router.navigate(['/admin/super']); } 

  exportarPDF([a,b]:string[]) {
    const tituloReporte='Reporte de Citas';
    const sede = this.usuarioSesion.rol === 'Super Administrador' ? this.filtroSedeDashboard : this.usuarioSesion.idSede;
    const filtros = this.parametros(1,a,b,50).slice('?pagina=1'.length);
    todasLasPaginas(p => this.api.getCitasPorSede(sede, '?pagina=' + p + filtros)).subscribe({
      next: filas => filas.length ? this.imprimir(filas, tituloReporte,a,b)
        : this.alertService.mostrarAlerta('Sin resultados', 'No hay citas para los filtros seleccionados.', 'warning'),
      error: () => this.alertService.mostrarAlerta('Error', 'No se pudo generar el reporte completo. Revisa las fechas.', 'error')
    });
  }

  imprimir(filas: any[], tituloReporte: string,a:string,b:string) {
    const doc = new jsPDF(); const img = new Image(); img.src = 'images/Sin_titulo.png';
    img.onload = () => { doc.addImage(img, 'PNG', 15, 10, 180, 25); this.generarContenidoReporte(doc, filas, tituloReporte,a,b, 45); };
    img.onerror = () => { doc.setFontSize(16); doc.setTextColor(5, 90, 28); doc.text('Registro Civil', 14, 15); this.generarContenidoReporte(doc, filas, tituloReporte,a,b, 25); };
  }

  generarContenidoReporte(doc: any, filas: any[], tituloReporte: string,a:string,b:string, startY: number) {
    doc.setFontSize(13); doc.setTextColor(5, 90, 28); doc.setFont("helvetica", "bold"); doc.text(tituloReporte, 14, startY);
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.setTextColor(80, 80, 80);
    let y = startY + 6; doc.text(`Generado el: ${new Date().toLocaleString()} por el usuario: ${this.usuarioSesion?.username || 'Sistema'}`, 14, y); y += 5; doc.text(`Sede operativa del usuario: ${this.usuarioSesion?.sede || 'Global'}`, 14, y); y += 5;
    const sedeFiltro = this.usuarioSesion?.rol === 'Super Administrador'
      ? (this.filtroSedeDashboard > 0 ? (this.sedes.find(s => Number(s.idSede) === Number(this.filtroSedeDashboard))?.nombre || `Sede ${this.filtroSedeDashboard}`) : 'Todas las sedes')
      : (this.usuarioSesion?.sede || 'Sede asignada');
    const filtros = [`Sede: ${sedeFiltro}`];
    if (this.textoBusquedaDashboard.trim()) filtros.push(`Búsqueda: ${this.textoBusquedaDashboard.trim()}`);
    if (this.tipoFiltro) filtros.push('Estado de cita: ' + this.tipoFiltro);
    filtros.push(`Desde ${a || 'el inicio'} hasta ${b || 'la última fecha'}`);
    if (this.incluirPendientes) filtros.push('Incluye turnos presenciales vigentes fuera del rango');
    if (this.filtroTramite) filtros.push(`Trámite: ${this.filtroTramite}`);
    doc.setFont("helvetica", "bold");
    const textoFiltros = doc.splitTextToSize(`Filtros aplicados: ${filtros.join(' · ')}`, 180);
    doc.text(textoFiltros, 14, y); y += textoFiltros.length * 4 + 4;
    autoTable(doc, { head: [['Fecha y hora','Folio','Ciudadano / CURP','Sede','Trámite','Estado']],
      body: filas.map(c => [c.fechaStr+' '+c.hora,c.folio,[c.ciudadano,c.curp].filter(Boolean).join(' / '),c.sede,c.tramite,c.estatus]), startY: y, theme: 'grid', headStyles: { fillColor: [5, 90, 28], textColor: 255 }, alternateRowStyles: { fillColor: [255, 255, 255] }, styles: { fontSize: 7, cellPadding: 1, textColor: [0, 0, 0], lineColor: [200, 200, 200] },
      didParseCell: (data: any) => { if (data.section === 'body' && data.cell.text && data.cell.text.length > 0) { for (let i = 0; i < data.cell.text.length; i++) { data.cell.text[i] = data.cell.text[i].replace(/(\d{2}:\d{2})(\d{2}\/\d{2}\/\d{4})/, '$1\n$2'); } } }
    });
    doc.save(`${tituloReporte.replace(/ /g, '_')}_${new Date().getTime()}.pdf`);
  }

  private consultaPeticiones?: import('rxjs').Subscription;

  private refrescarNotificaciones() {
    if (this.consultaPeticiones && !this.consultaPeticiones.closed) return;
    if (this.usuarioSesion?.rol !== 'Super Administrador') {
      this.cargarMisPeticiones();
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

  cargarMisPeticiones() {
    if (!this.usuarioSesion) return;
    this.consultaPeticiones = this.api.getMisPeticiones(this.usuarioSesion.username).subscribe({
      next: (res: any) => {
        // ARREGLO DEL BUG: Eliminamos datos duplicados del backend
        const unicas = res.filter((v:any, i:number, a:any) => a.findIndex((t:any) => t.idPeticion === v.idPeticion) === i);
        this.misPeticiones = unicas;
        this.notificacionesNuevas = this.misPeticiones.filter((p: any) => p.estatus === 'RESUELTA' && !p.leido).length;
        this.cdr.detectChanges();
      },
      error: () => {}
    });
  }

  abrirBandeja() {
    if (this.usuarioSesion?.rol === 'Super Administrador') {
      this.api.marcarLeidasAdmin().subscribe();
      this.router.navigate(['/admin/soporte']);
    } else {
      this.mostrarBandeja = true;
      this.api.marcarLeidasUsuario(this.usuarioSesion.username).subscribe();
      this.notificacionesNuevas = 0;
      this.cdr.detectChanges();
    }
  }

  cerrarBandeja() { this.mostrarBandeja = false; this.cdr.detectChanges(); }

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


}
