import { Component, inject, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ApiService } from '../../api.service';
import { AlertService } from '../../alert.service'; // NUEVO MENSAJERO
import { environment } from '../../../environments/environment';
import { PHONE_COUNTRY_CODES, formatPhoneForApi, maxNationalPhoneDigits, parsePhoneForEditor } from '../../phone-utils';
import { ordenarSedesParaMostrar } from '../../sede-utils';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
declare var grecaptcha: any;

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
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
  textoBusquedaDashboard: string = '';
  cargandoCitasDashboard: boolean = false;
  paginaActualCitas: number = 1;
  totalPaginasCitas: number = 1;
  evitarBucleCitas: boolean = false;
  
  notificacionesNuevas: number = 0; 
  mostrarBandeja: boolean = false;
  mostrarModalPeticion: boolean = false;
  misPeticiones: any[] = [];
  nuevaPeticion = { username: '', tipo: 'SOPORTE TÉCNICO', descripcion: '' };
  
  peticionDesdeLogin: boolean = false;
  usuariosSoporte: any[] = [];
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

  ngOnInit() {
    const sessionUser = sessionStorage.getItem('usuarioRC');
    if (sessionUser) {
      this.usuarioSesion = JSON.parse(sessionUser);
      if (this.usuarioSesion.rol === 'Dirección') {
        this.router.navigate(['/admin/super']);
        return;
      }
      this.cargarCitasDashboard(1);

      if (this.usuarioSesion.rol === 'Super Administrador') {
        this.api.getSedes().subscribe({ next: (sedes: any) => { this.sedes = ordenarSedesParaMostrar(sedes); this.filtroSedeDashboard = 0; this.cdr.detectChanges(); } });
        this.api.getPeticionesAdmin().subscribe({ 
          next: (res: any) => { 
            // ARREGLO DEL BUG: Eliminamos clones (datos repetidos) de la base de datos
            const unicas = res.filter((v:any, i:number, a:any) => a.findIndex((t:any) => t.idPeticion === v.idPeticion) === i);
            this.notificacionesNuevas = unicas.filter((p: any) => p.estatus === 'PENDIENTE' && !p.leido).length; 
            this.cdr.detectChanges(); 
          } 
        });
      } else {
        this.cargarMisPeticiones();
      }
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

  cargarCitasDashboard(paginaSolicitada: number = 1) { 
    if (this.evitarBucleCitas) return;
    this.evitarBucleCitas = true;
    this.cargandoCitasDashboard = true;

    let queryParams = `?pagina=${paginaSolicitada}&registrosPorPagina=50`; 
    if (this.textoBusquedaDashboard && this.textoBusquedaDashboard.trim().length > 0) { 
      queryParams += `&busqueda=${encodeURIComponent(this.textoBusquedaDashboard)}`; 
    } else { 
      queryParams += `&fecha=${this.fechaDashboard}`; 
    } 
    
    const sedeConsulta = this.usuarioSesion.rol === 'Super Administrador' ? this.filtroSedeDashboard : this.usuarioSesion.idSede;
    this.api.getCitasPorSede(sedeConsulta, queryParams).subscribe({ 
      next: (res: any) => { 
        const data = res.datos || []; 
        this.paginaActualCitas = res.paginaActual || 1;
        this.totalPaginasCitas = res.totalPaginas || 1;
        const tramites = [...new Set(data.map((c: any) => c.tramite))] as string[];
        this.citasDiaOriginales = data; 
        this.tramitesUnicos = tramites; 
        this.aplicarFiltroTramite(); 
        this.evitarBucleCitas = false; 
        this.cargandoCitasDashboard = false;
        this.cdr.detectChanges(); 
      }, 
      error: () => {
        this.evitarBucleCitas = false; 
        this.cargandoCitasDashboard = false;
        this.alertService.mostrarAlerta('Error', 'No se pudieron cargar las citas.', 'error');
        this.cdr.detectChanges();
      } 
    }); 
  }

  aplicarFiltroTramite() { 
    if (this.filtroTramite) { this.citasDia = this.citasDiaOriginales.filter(c => c.tramite === this.filtroTramite); } 
    else { this.citasDia = [...this.citasDiaOriginales]; } 
    this.cdr.detectChanges();
  }

  limpiarBusqueda() { this.textoBusquedaDashboard = ''; this.filtroTramite = ''; this.cargarCitasDashboard(1); }

  actualizarEstatusCita(folio: string, nuevoEstatus: string) { 
    this.api.actualizarEstatusCita(folio, { nuevoEstatus: nuevoEstatus, idUsuarioInterno: this.usuarioSesion.idUsuario }).subscribe({ 
      next: (res: any) => { 
        this.alertService.mostrarAlerta('Éxito', res.mensaje, 'success'); 
        this.cargarCitasDashboard(this.paginaActualCitas); 
      }, 
      error: () => this.alertService.mostrarAlerta('Error', 'Error al actualizar estatus.', 'error') 
    }); 
  }
  
  abrirConfirmacion(titulo: string, msj: string, accion: any) { 
    this.alertService.mostrarConfirmacion(titulo, msj, () => { accion(); });
  }

  irABitacora() { this.router.navigate(['/admin/bitacora']); } 
  irASuperAdmin() { this.router.navigate(['/admin/super']); } 

  exportarPDF(idTabla: string, tituloReporte: string) {
    const doc = new jsPDF(); const img = new Image(); img.src = 'images/Sin_titulo.png';
    img.onload = () => { doc.addImage(img, 'PNG', 15, 10, 180, 25); this.generarContenidoReporte(doc, idTabla, tituloReporte, 45); };
    img.onerror = () => { doc.setFontSize(16); doc.setTextColor(5, 90, 28); doc.text('Registro Civil', 14, 15); this.generarContenidoReporte(doc, idTabla, tituloReporte, 25); };
  }

  generarContenidoReporte(doc: any, idTabla: string, tituloReporte: string, startY: number) {
    doc.setFontSize(13); doc.setTextColor(5, 90, 28); doc.setFont("helvetica", "bold"); doc.text(tituloReporte, 14, startY);
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.setTextColor(80, 80, 80);
    let y = startY + 6; doc.text(`Generado el: ${new Date().toLocaleString()} por el usuario: ${this.usuarioSesion?.username || 'Sistema'}`, 14, y); y += 5; doc.text(`Sede operativa del usuario: ${this.usuarioSesion?.sede || 'Global'}`, 14, y); y += 5;
    const sedeFiltro = this.usuarioSesion?.rol === 'Super Administrador'
      ? (this.filtroSedeDashboard > 0 ? (this.sedes.find(s => Number(s.idSede) === Number(this.filtroSedeDashboard))?.nombre || `Sede ${this.filtroSedeDashboard}`) : 'Todas las sedes')
      : (this.usuarioSesion?.sede || 'Sede asignada');
    const filtros = [`Sede: ${sedeFiltro}`];
    if (this.textoBusquedaDashboard.trim()) filtros.push(`Búsqueda: ${this.textoBusquedaDashboard.trim()}`);
    else if (this.fechaDashboard) filtros.push(`Fecha: ${this.fechaDashboard}`);
    if (this.filtroTramite) filtros.push(`Trámite: ${this.filtroTramite}`);
    doc.setFont("helvetica", "bold");
    const textoFiltros = doc.splitTextToSize(`Filtros aplicados: ${filtros.join(' · ')}`, 180);
    doc.text(textoFiltros, 14, y); y += textoFiltros.length * 4 + 4;
    autoTable(doc, { html: `#${idTabla}`, startY: y, theme: 'grid', headStyles: { fillColor: [5, 90, 28], textColor: 255 }, alternateRowStyles: { fillColor: [255, 255, 255] }, styles: { fontSize: 7, cellPadding: 1, textColor: [0, 0, 0], lineColor: [200, 200, 200] },
      didParseCell: (data: any) => { if (data.section === 'body' && data.cell.text && data.cell.text.length > 0) { for (let i = 0; i < data.cell.text.length; i++) { data.cell.text[i] = data.cell.text[i].replace(/(\d{2}:\d{2})(\d{2}\/\d{2}\/\d{4})/, '$1\n$2'); } } }
    });
    doc.save(`${tituloReporte.replace(/ /g, '_')}_${new Date().getTime()}.pdf`);
  }

  cargarMisPeticiones() {
    if (!this.usuarioSesion) return;
    this.api.getMisPeticiones(this.usuarioSesion.username).subscribe({
      next: (res: any) => {
        // ARREGLO DEL BUG: Eliminamos datos duplicados del backend
        const unicas = res.filter((v:any, i:number, a:any) => a.findIndex((t:any) => t.idPeticion === v.idPeticion) === i);
        this.misPeticiones = unicas;
        this.notificacionesNuevas = this.misPeticiones.filter((p: any) => p.estatus === 'RESUELTA' && !p.leido).length;
        this.cdr.detectChanges();
      }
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

 abrirModalPeticion(desdeLogin: boolean) {
    this.peticionDesdeLogin = desdeLogin;
    this.nuevaPeticion.username = this.usuarioSesion?.username || '';
    this.mostrarModalPeticion = true;

    // MAGIA: Le damos 100ms a Angular para que termine de abrir el modal en pantalla
    setTimeout(() => {
      if (typeof grecaptcha !== 'undefined') {
        const elemento = document.getElementById('recaptcha-soporte');
        
        // Verificamos que el div exista y esté vacío para no dibujarlo doble
      // Verificamos que el div exista y esté vacío para no dibujarlo doble
        if (elemento && elemento.innerHTML === '') {
          grecaptcha.render('recaptcha-soporte', {
            'sitekey': environment.recaptchaSiteKey
          });
        }
      }
    }, 100);
  }
  cerrarModalPeticion() {
    this.mostrarModalPeticion = false;
    this.nuevaPeticion = { username: '', tipo: 'SOPORTE TÉCNICO', descripcion: '' };
    this.cdr.detectChanges();
  }

 enviarPeticion() {
    // 1. Extraemos el token del widget de Google
    const token = typeof grecaptcha !== 'undefined' ? grecaptcha.getResponse() : null;
    
    if (!token) {
      this.alertService.mostrarAlerta('Atención', 'Por favor, marque la casilla de seguridad reCAPTCHA.', 'warning');
      return;
    }

    if (!this.nuevaPeticion.username || !this.nuevaPeticion.descripcion) {
      this.alertService.mostrarAlerta('Atención', 'Debe llenar todos los campos de la petición.', 'warning');
      return;
    }

    // 2. Enviamos los 2 parámetros requeridos
    this.api.enviarPeticion(this.nuevaPeticion, token).subscribe({
      next: (res: any) => {
        if (typeof grecaptcha !== 'undefined') { try { grecaptcha.reset(); } catch { /* El widget pudo desmontarse */ } }
        this.cerrarModalPeticion();
        this.alertService.mostrarAlerta('Éxito', res.mensaje || 'Su petición ha sido enviada.', 'success');
      },
      error: (err: any) => {
        const msj = err.error?.mensaje || 'No se pudo enviar la petición.';
        this.alertService.mostrarAlerta('Error', msj, 'error');
        if (typeof grecaptcha !== 'undefined') grecaptcha.reset(); 
      }
    });
  }
}
