import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  crearPeticionSoporte(peticion: { usernameSolicitante: string; tipoPeticion: string; descripcion: string; }) {
    return this.http.post(`${this.apiUrl}/Peticiones/Soporte`, peticion);
  }
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl;

  // === AUTH ===
  login(credenciales: any) { return this.http.post(`${this.apiUrl}/Auth/login`, credenciales); }
  logout(idAcceso: number) { return this.http.post(`${this.apiUrl}/Auth/logout/${idAcceso}`, {}); }

  // === CONFIGURACIÓN Y CATÁLOGOS ===
  getReglasCalendario() { return this.http.get(`${this.apiUrl}/Configuracion/ReglasCalendario`); }
  agregarDiaInhabil(dia: any) { return this.http.post(`${this.apiUrl}/Configuracion/DiasInhabiles`, dia); }
  eliminarDiaInhabil(id: number) { return this.http.delete(`${this.apiUrl}/Configuracion/DiasInhabiles/${id}`); }
  getAvisoActivo() { return this.http.get(`${this.apiUrl}/Avisos/Activo`); }
  getSedes() { return this.http.get(`${this.apiUrl}/Sedes`); }
  getTramites(idSede?: number) {
    const params = idSede == null ? undefined : new HttpParams().set('idSede', idSede);
    return this.http.get(`${this.apiUrl}/Tramites`, { params });
  }
  getTramitesAdmin(idSede: number) { return this.http.get(`${this.apiUrl}/Tramites/Admin?idSede=${idSede}`); }
  actualizarCategoria(id: number, idSede: number, payload: any) { return this.http.put(`${this.apiUrl}/Tramites/Categoria/${id}?idSede=${idSede}`, payload); }

  // === CITAS CIUDADANO ===
  getHorarios(idSede: number, idTramite: number, fecha: string) { return this.http.get<string[]>(`${this.apiUrl}/Citas/Horarios?idSede=${idSede}&idTramite=${idTramite}&fecha=${fecha}`); }
  agendarCita(solicitud: any) { return this.http.post(`${this.apiUrl}/Citas`, solicitud); }
  buscarCita(folio: string, token: string) { return this.http.get(`${this.apiUrl}/Citas/${folio}?captchaToken=${token}`); }
  cancelarCita(folio: string) { return this.http.put(`${this.apiUrl}/Citas/${folio}/cancelar`, {}); }
  reagendarCita(folio: string, payload: any) { return this.http.put(`${this.apiUrl}/Citas/${folio}/reagendar`, payload); }
  elegirAtencionPresencial(folio: string) { return this.http.put(`${this.apiUrl}/Citas/${folio}/atencion-presencial`, {}); }

  // === GESTIÓN DE CITAS (EMPLEADOS) ===
  getCitasPorSede(idSede: number, urlParams: string) { return this.http.get(`${this.apiUrl}/Citas/PorSede/${idSede}${urlParams}`); }
  actualizarEstatusCita(folio: string, payload: any) { return this.http.put(`${this.apiUrl}/Citas/${folio}/actualizarEstatus`, payload); }

  // === BITÁCORA ===
  getBitacora(urlParams: string) { return this.http.get(`${this.apiUrl}/Bitacora${urlParams}`); }
  deshacerBitacora(id: number) { return this.http.post(`${this.apiUrl}/Bitacora/Deshacer/${id}`, {}); }

  // === USUARIOS Y ACCESOS ===
  getUsuarios() { return this.http.get(`${this.apiUrl}/Usuarios`); }
  getRoles() { return this.http.get(`${this.apiUrl}/Usuarios/Roles`); }
  getUsuariosSoporte() { return this.http.get(`${this.apiUrl}/Usuarios/Soporte`); }
  crearUsuario(usuario: any) { return this.http.post(`${this.apiUrl}/Usuarios`, usuario); }
  toggleEstadoUsuario(id: number) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/estado`, {}); }
  cambiarPasswordUsuario(id: number, payload: any) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/password`, payload); }
  activarCuenta(id: number, payload: { password: string; correo: string; telefono: string }) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/activar-cuenta`, payload); }
  actualizarPerfil(id: number, payload: { correo: string; telefono: string }) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/perfil`, payload); }
  cambiarSedeUsuario(id: number, payload: any) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/sede`, payload); }
  getAccesos(urlParams: string) { return this.http.get(`${this.apiUrl}/Usuarios/Accesos${urlParams}`); }
  cerrarSesionRemota(id: number) { return this.http.put(`${this.apiUrl}/Usuarios/Accesos/${id}/cerrar`, {}); }
  verificarEstadoSesion(username: string) { return this.http.get(`${this.apiUrl}/Usuarios/EstadoSesion/${username}`); }

  // === MONITOREO Y BLOQUEO DE IPs (ANTI-COYOTES) ===
  getPanelIps(paramsObj: { idSede: number; busquedaIp?: string; vista?: string; umbral?: number }) {
    let params = new HttpParams()
      .set('idSede', paramsObj.idSede ?? 0)
      .set('vista', paramsObj.vista || 'sospechosas')
      .set('umbral', paramsObj.umbral ?? 2);
    if (paramsObj.busquedaIp && paramsObj.busquedaIp.trim()) {
      params = params.set('busquedaIp', paramsObj.busquedaIp.trim());
    }
    return this.http.get(`${this.apiUrl}/Ips/Panel`, { params });
  }
  getHistorialIp(ip: string, idSede: number = 0) {
    const params = new HttpParams().set('ip', ip.trim()).set('idSede', idSede ?? 0);
    return this.http.get(`${this.apiUrl}/Ips/Historial`, { params });
  }
  bloquearIp(payload: { ipOrigen: string; idSede?: number | null; motivo: string }) {
    return this.http.post(`${this.apiUrl}/Ips/Bloquear`, payload);
  }
  desbloquearIp(idBloqueo: number) {
    return this.http.put(`${this.apiUrl}/Ips/${idBloqueo}/desbloquear`, {});
  }

  // === PETICIONES ===
  getMisPeticiones(username: string) { return this.http.get(`${this.apiUrl}/Peticiones/MisPeticiones/${username}`); }
  getPeticionesAdmin(idSede?: number) {
    const params = idSede == null || idSede === 0 ? undefined : new HttpParams().set('idSede', idSede);
    return this.http.get(`${this.apiUrl}/Peticiones`, { params });
  }
  marcarLeidasUsuario(username: string) { return this.http.put(`${this.apiUrl}/Peticiones/MarcarLeidasUsuario/${username}`, {}); }
  marcarLeidasAdmin() { return this.http.put(`${this.apiUrl}/Peticiones/MarcarLeidasAdmin`, {}); }
  
  // MODIFICADO: Agregamos el captchaToken
  enviarPeticion(payload: any, captchaToken: string) {
    const params = new HttpParams().set('captchaToken', captchaToken);
    return this.http.post(`${this.apiUrl}/Peticiones`, payload, { params });
  }
  
  resolverPeticion(id: number, payload: any) { return this.http.put(`${this.apiUrl}/Peticiones/${id}/resolver`, payload); }
}
