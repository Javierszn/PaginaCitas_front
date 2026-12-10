import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../environments/environment';

export interface AvisoPortal {
  idAviso: number;
  titulo: string;
  imagenUrl: string;
  enlaceUrl?: string | null;
}

export interface HorarioOficialia {
  diaSemana: number;
  horaApertura: string;
  horaCierre: string;
}

export interface DatosOficialia {
  nombre: string;
  municipio: string;
  direccion: string;
  telefono: string;
  esOficinaEnlace: boolean;
  horarios: HorarioOficialia[];
}

export interface Oficialia extends DatosOficialia {
  idSede: number;
  activa: boolean;
}

export interface HorarioAgenda {
  hora: string;
  idCupoExtra: number | null;
}

export interface DatosCupoExtra {
  idSede: number;
  idCategoria: number;
  fecha: string;
  horaInicio: string;
  horaFin: string | null;
  horaEspecifica: boolean;
  duracionMinutos: number;
  citasPorHorario: number;
  cupoExtra: number;
}

export interface CupoExtraListado {
  idCupoExtra: number;
  categoria: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  horaEspecifica: boolean;
  usadas: number;
  cupoExtra: number;
  activo: boolean;
  diaInhabil: boolean;
  duracionMinutos: number;
  citasPorHorario: number;
  creadoPor: string;
  sede: string;
}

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
  getReglasCalendario(id?: number, idSede?: number) {
    let params = new HttpParams();
    if (id) params = params.set('idTramite', id);
    if (idSede) params = params.set('idSede', idSede);
    return this.http.get(`${this.apiUrl}/Configuracion/ReglasCalendario`, { params });
  }
  agregarDiaInhabil(dia: { fecha: string; motivo: string; idSede: number | null }) { return this.http.post<{ mensaje: string }>(`${this.apiUrl}/Configuracion/DiasInhabiles`, dia); }
  eliminarDiaInhabil(id: number) { return this.http.delete(`${this.apiUrl}/Configuracion/DiasInhabiles/${id}`); }
  avisos() { return this.http.get<AvisoPortal[]>(`${this.apiUrl}/Avisos/Activos`, { cache: 'no-cache' }); }
  publicar(imagen: string, retirar: boolean, idAviso?: number, enlaceUrl?: string | null) {
    return this.http.post(`${this.apiUrl}/Avisos`, { imagen, retirar, idAviso, enlaceUrl });
  }
  editarAviso(id: number, cambios: { imagen?: string; enlaceUrl?: string }) {
    return this.http.put<void>(`${this.apiUrl}/Avisos/${id}`, cambios);
  }
  getAvisoActivo() { return this.http.get(`${this.apiUrl}/Avisos/Activo`); }
  getSedes() { return this.http.get(`${this.apiUrl}/Sedes`); }
  getOficialias() { return this.http.get<Oficialia[]>(`${this.apiUrl}/Sedes/Admin`); }
  crearOficialia(datos: DatosOficialia) { return this.http.post<Oficialia>(`${this.apiUrl}/Sedes`, datos); }
  editarOficialia(id: number, datos: DatosOficialia) { return this.http.put<Oficialia>(`${this.apiUrl}/Sedes/${id}`, datos); }
  impactoOficialia(id: number) {
    return this.http.get<{ citasFuturas: number; usuariosAsignados: number }>(`${this.apiUrl}/Sedes/${id}/Impacto`);
  }
  estadoOficialia(id: number, activa: boolean) { return this.http.put<void>(`${this.apiUrl}/Sedes/${id}/Estado`, { activa }); }
  getTramites(idSede?: number, foraneo = false) {
    let params = new HttpParams().set('foraneo', foraneo);
    if (idSede != null) params = params.set('idSede', idSede);
    return this.http.get(`${this.apiUrl}/Tramites`, { params });
  }
  getTramitesAdmin(idSede: number) { return this.http.get(`${this.apiUrl}/Tramites/Admin?idSede=${idSede}`); }
  actualizarCategoria(id: number, idSede: number, payload: any) { return this.http.put(`${this.apiUrl}/Tramites/Categoria/${id}?idSede=${idSede}`, payload); }
  getCuposExtra(idSede: number) {
    return this.http.get<CupoExtraListado[]>(`${this.apiUrl}/Configuracion/CuposExtra`, { params: { idSede } });
  }
  crearCupoExtra(datos: DatosCupoExtra) {
    return this.http.post<{ mensaje: string }>(`${this.apiUrl}/Configuracion/CuposExtra`, datos);
  }
  desactivarCupoExtra(id: number) {
    return this.http.put<{ mensaje: string }>(`${this.apiUrl}/Configuracion/CuposExtra/${id}/Desactivar`, {});
  }

  // === CITAS CIUDADANO ===
  getHorarios(idSede: number, idTramite: number, fecha: string, folio = "") { return this.http.get<string[]>(`${this.apiUrl}/Citas/Horarios?idSede=${idSede}&idTramite=${idTramite}&fecha=${fecha}&folioReagendar=${encodeURIComponent(folio)}`); }
  getHorariosAsistidos(idSede: number, idTramite: number, fecha: string) {
    return this.http.get<HorarioAgenda[]>(`${this.apiUrl}/Citas/HorariosAsistidos`, { params: { idSede, idTramite, fecha, asistida: true } });
  }
  getFechasExtra(idSede: number, idTramite: number, desde: string, hasta: string) {
    return this.http.get<string[]>(`${this.apiUrl}/Citas/FechasExtra`, { params: { idSede, idTramite, desde, hasta, asistida: true } });
  }
  agendarCita(solicitud: any) { return this.http.post(`${this.apiUrl}/Citas`, solicitud); }
  buscarCita(folio: string, token: string) {
    const params = new HttpParams().set('captchaToken', token);
    return this.http.get(`${this.apiUrl}/Citas/${encodeURIComponent(folio)}`, { params });
  }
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
  editarDatosUsuario(id: number, datos: { nombreCompleto: string; username: string }) {
    return this.http.put<{ mensaje: string; cambioUsername: boolean }>(`${this.apiUrl}/Usuarios/${id}/Datos`, datos);
  }
  toggleEstadoUsuario(id: number) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/estado`, {}); }
  cambiarPasswordUsuario(id: number, payload: any) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/password`, payload); }
  activarCuenta(id: number, payload: { password: string; correo: string; telefono: string }) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/activar-cuenta`, payload); }
  actualizarPerfil(id: number, payload: { correo: string; telefono: string }) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/perfil`, payload); }
  cambiarRolUsuario(id: number, idRol: number) { return this.http.put<{ mensaje: string }>(`${this.apiUrl}/Usuarios/${id}/rol`, { idRol }); }
  cambiarSedeUsuario(id: number, payload: any) { return this.http.put(`${this.apiUrl}/Usuarios/${id}/sede`, payload); }
  getAccesos(urlParams: string) { return this.http.get(`${this.apiUrl}/Usuarios/Accesos${urlParams}`); }
  cerrarSesionRemota(id: number) { return this.http.put(`${this.apiUrl}/Usuarios/Accesos/${id}/cerrar`, {}); }
  verificarEstadoSesion(username: string) { return this.http.get(`${this.apiUrl}/Usuarios/EstadoSesion/${username}`); }

  // === MONITOREO Y BLOQUEO DE IPs (ANTI-COYOTES) ===
  getPanelIps(paramsObj: { desde?: string; hasta?: string; idSede: number; busquedaIp?: string; vista?: string; umbral?: number }) {
    let params = new HttpParams()
      .set('idSede', paramsObj.idSede ?? 0)
      .set('vista', paramsObj.vista || 'sospechosas')
      .set('umbral', paramsObj.umbral ?? 2);
    if (paramsObj.desde) params = params.set('desde', paramsObj.desde);
    if (paramsObj.hasta) params = params.set('hasta', paramsObj.hasta);
    if (paramsObj.busquedaIp && paramsObj.busquedaIp.trim()) {
      params = params.set('busquedaIp', paramsObj.busquedaIp.trim());
    }
    return this.http.get(`${this.apiUrl}/Ips/Panel`, { params });
  }
  getHistorialIp(ip: string, idSede: number = 0, desde = '', hasta = '') {
    let params = new HttpParams().set('ip', ip.trim()).set('idSede', idSede ?? 0);
    if (desde) params = params.set('desde', desde);
    if (hasta) params = params.set('hasta', hasta);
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
  contarPeticionesPendientes() {
    return this.http.get<number>(`${this.apiUrl}/Peticiones/PendientesSinLeer`);
  }

  getPeticionesAdmin(idSede?: number) {
    const params = idSede == null || idSede === 0 ? undefined : new HttpParams().set('idSede', idSede);
    return this.http.get(`${this.apiUrl}/Peticiones`, { params });
  }
  marcarLeidasUsuario(username: string) { return this.http.put(`${this.apiUrl}/Peticiones/MarcarLeidasUsuario/${username}`, {}); }
  marcarLeidasAdmin() { return this.http.put(`${this.apiUrl}/Peticiones/MarcarLeidasAdmin`, {}); }
  
  // MODIFICADO: Agregamos el captchaToken
  enviarPeticion(payload: { username?: string; tipo: string; descripcion?: string }, captchaToken: string) {
    const params = new HttpParams().set('captchaToken', captchaToken);
    return this.http.post<{ mensaje: string }>(`${this.apiUrl}/Peticiones`, payload, { params });
  }
  
  resolverPeticion(id: number, payload: any) { return this.http.put(`${this.apiUrl}/Peticiones/${id}/resolver`, payload); }
}
