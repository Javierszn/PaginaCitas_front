import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, Input, OnChanges, OnDestroy, OnInit, SimpleChanges, inject, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AlertService } from './alert.service';
import { ApiService, CupoExtraListado, DatosCupoExtra } from './api.service';
import { enPeriodo } from './filtros';
import { PaginacionComponent } from './paginacion';
import { PdfComponent, PeriodoComponent } from './periodo';

export interface ReporteCuposExtra {
  filtros: string[];
  filas: (string | number)[][];
}

const MENSAJE_FECHA_BLOQUEADA = 'No se permiten cupos extra en fines de semana ni en días inhábiles.';

interface CategoriaAgenda {
  idCategoria: number;
  nombreCategoria: string;
  activa?: boolean;
  duracionMinutos: number;
  citasPorHorario: number;
  preciosPorTramite: { activo: boolean }[];
}

@Component({
  selector: 'rc-cupos-extra',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginacionComponent, PeriodoComponent, PdfComponent],
  styles: `
    .cupo-fila, .cupo-horas {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      align-items: end;
      gap: .75rem;
    }
    .cupo-fila + .cupo-fila { margin-top: .75rem; }
    .cupo-fila-horario { grid-template-columns: minmax(0, 1fr) minmax(0, 1.45fr) minmax(0, 1fr) minmax(0, 1fr); }
    .cupo-fila label { display: block; min-width: 0; }
    .cupo-fila .btn { min-height: 40px; }
    .cupo-horas { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .cupo-horas input { min-width: 0; }
    .cupo-estado-filtro { flex: 1 1 7rem; max-width: 10rem; }
    .cupo-estado-filtro select { min-height: 40px; margin-top: .3rem; }
    @media (max-width: 991.98px) { .cupo-fila { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 575.98px) { .cupo-fila { grid-template-columns: minmax(0, 1fr); } }
  `,
  template: `
    <section class="mt-3" aria-labelledby="titulo-cupos-extra">
      <details class="agenda-categoria">
        <summary>
          <span class="agenda-resumen">
            <strong id="titulo-cupos-extra">Cupos Extra (Solo Informes-Agendador)</strong>
            <span class="small text-secondary">
              @if (errorLista) {
                No se pudo consultar la sede
              } @else if (cargando && !cargaSilenciosa && !cupos.length) {
                Consultando cupos extra…
              } @else {
                @let activos = cuposActivos;
                {{ activos === 1 ? '1 cupo extra activo' : activos ? activos + ' cupos extra activos' : 'Sin cupos extra activos' }}
              }
            </span>
          </span>
          <i class="fa-solid fa-chevron-down agenda-chevron" aria-hidden="true"></i>
        </summary>
        <div class="agenda-contenido">
      <p class="small text-muted mb-3">Actualización automática cada 5 segundos</p>
      <form class="mb-4" (ngSubmit)="crear()">
        <fieldset [disabled]="!idSede || guardando || !categoriasActivas.length">
          <div class="cupo-fila">
          <label class="small fw-semibold">Categoría
            <select class="form-select" name="categoriaExtra" [(ngModel)]="form.idCategoria"
                    (ngModelChange)="heredarAgenda($event)" required>
              <option [ngValue]="0" disabled>Seleccionar categoría</option>
              @for (categoria of categoriasActivas; track categoria.idCategoria) {
                <option [ngValue]="categoria.idCategoria">{{ categoria.nombreCategoria }}</option>
              }
            </select>
          </label>
          <label class="small fw-semibold">Fecha
            <input class="form-control" type="date" name="fechaExtra" [min]="hoy" [(ngModel)]="form.fecha" required>
          </label>
          <label class="small fw-semibold">Duración (min)
            <input class="form-control" type="number" name="duracionExtra" min="1" max="1440" step="1" [(ngModel)]="form.duracionMinutos" required>
          </label>
          <label class="small fw-semibold">Multiplicador
            <select class="form-select" name="multiplicadorExtra" [(ngModel)]="form.citasPorHorario">
              @for (factor of [1, 2, 3, 4]; track factor) { <option [ngValue]="factor">x{{ factor }}</option> }
            </select>
          </label>
          </div>
          @if (fechaBloqueada(form.fecha)) { <small class="text-danger d-block mt-2" role="status">{{ mensajeFechaBloqueada }}</small> }
          <div class="cupo-fila cupo-fila-horario mt-2">
          <label class="small fw-semibold">Modo de horario
            <select class="form-select" name="modoHorarioExtra" [(ngModel)]="form.horaEspecifica">
              <option [ngValue]="false">Por rango (Inicio - Fin)</option>
              <option [ngValue]="true">Hora específica</option>
            </select>
          </label>
          <div [class.cupo-horas]="!form.horaEspecifica">
            <label class="small fw-semibold">{{ form.horaEspecifica ? 'Hora específica' : 'Hora inicio' }}
              <input class="form-control" type="time" name="desdeExtra" [(ngModel)]="form.horaInicio" required>
            </label>
            @if (!form.horaEspecifica) {
              <label class="small fw-semibold">Hora fin
                <input class="form-control" type="time" name="hastaExtra" [(ngModel)]="form.horaFin" required>
              </label>
            }
          </div>
          <label class="small fw-semibold">Cantidad de citas extra
            <input class="form-control" type="number" name="cantidadExtra" min="1" [max]="form.horaEspecifica ? form.citasPorHorario : 2147483647" step="1" [(ngModel)]="form.cupoExtra" required>
          </label>
          <button type="submit" class="btn btn-success w-100 fw-semibold">{{ guardando ? 'Guardando…' : 'Habilitar cupo extra' }}</button>
          </div>
        </fieldset>
      </form>
      <div class="mb-3 p-3 rounded-3 bg-light border-start border-4 border-success">
        <rc-periodo class="periodo-en-barra" [inicio]="desde" [fin]="hasta" (limpiar)="estadoFiltro=''" (cambio)="cambiarPeriodo($event)">
          <label periodo-filtro class="cupo-estado-filtro small fw-semibold" for="estado-filtro-cupos-extra">Estado
            <select id="estado-filtro-cupos-extra" class="form-select" [(ngModel)]="estadoFiltro" (ngModelChange)="pagina=1">
              <option value="">Todos</option>
              @for (estado of ['Activo', 'Bloqueado', 'Desactivado', 'Vencido']; track estado) { <option>{{ estado }}</option> }
            </select>
          </label>
          <rc-pdf periodo-accion [inicio]="desde" [fin]="hasta" (pdf)="prepararReporte($event)"></rc-pdf>
        </rc-periodo>
      </div>
      @if (errorLista) {
        <p class="small text-danger" role="alert">{{ errorLista }}</p>
      } @else if (cargando && !cargaSilenciosa && !cupos.length) {
        <p class="small text-muted" role="status">Consultando cupos extra…</p>
      } @else if (!cuposFiltrados.length) {
        <p class="small text-muted mb-0">No hay cupos extra con los filtros seleccionados.</p>
      } @else {
        <div class="table-responsive">
          <table class="table table-sm align-middle mb-0">
            <thead>
              <tr><th scope="col">Categoría</th><th scope="col">Fecha y horario</th>
                <th scope="col">Usadas / cupo</th><th scope="col">Estado</th><th scope="col">Acción</th></tr>
            </thead>
            <tbody>
              @for (cupo of cuposVisibles; track cupo.idCupoExtra) {
                <tr>
                  <td>{{ cupo.categoria }}</td>
                  <td>{{ cupo.fecha | date:'dd/MM/yyyy' }}<br>{{ horario(cupo) }}</td>
                  <td>{{ cupo.usadas }} / {{ cupo.cupoExtra }}</td>
                  <td>
                    <span class="badge" [class.bg-success]="estado(cupo) === 'Activo'"
                          [class.bg-secondary]="estado(cupo) !== 'Activo'">{{ estado(cupo) }}</span>
                  </td>
                  <td>
                    @if (cupo.activo && cupo.fecha >= hoy) {
                      <button type="button" class="btn btn-sm btn-outline-danger" [disabled]="guardando"
                              (click)="desactivar(cupo)">Desactivar</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <rc-paginacion etiqueta="Páginas de cupos extra" [pagina]="pagina" [totalPaginas]="totalPaginas"
                       (cambioPagina)="pagina=$event"></rc-paginacion>
      }
        </div>
      </details>
    </section>
  `
})
export class CuposExtraComponent implements OnChanges, OnInit, OnDestroy {
  @Input({ required: true }) idSede = 0;
  @Input({ required: true }) categorias: CategoriaAgenda[] = [];
  @Input({ required: true }) diasInhabiles: { fecha: string; idSede: number | null }[] = [];
  readonly reporte = output<ReporteCuposExtra>();
  private api = inject(ApiService);
  private alertas = inject(AlertService);
  private destruir = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private consulta?: Subscription;
  private intervalo?: ReturnType<typeof setInterval>;

  protected readonly hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Mexico_City' });
  protected readonly mensajeFechaBloqueada = MENSAJE_FECHA_BLOQUEADA;
  protected form = this.formularioInicial();
  protected cupos: CupoExtraListado[] = [];
  protected guardando = false;
  protected cargando = false;
  protected cargaSilenciosa = false;
  protected errorLista = '';
  protected desde = '';
  protected hasta = '';
  protected estadoFiltro = '';
  protected pagina = 1;
  private readonly porPagina = 5;

  ngOnInit() {
    this.intervalo = setInterval(() => {
      if (!document.hidden && this.idSede && !this.guardando && !this.cargando) this.cargar(true);
    }, 5000);
  }

  ngOnDestroy() {
    clearInterval(this.intervalo);
  }

  ngOnChanges(cambios: SimpleChanges) {
    if (cambios['idSede']) {
      this.form = this.formularioInicial();
      this.cupos = [];
      this.pagina = 1;
      this.cargar();
    } else if (cambios['diasInhabiles']) {
      this.cargar();
    }
  }

  protected get categoriasActivas() {
    const opciones = new Map<number, CategoriaAgenda>();
    for (const categoria of this.categorias) {
      if (categoria.activa !== false && categoria.preciosPorTramite.some(s => s.activo) && !opciones.has(categoria.idCategoria))
        opciones.set(categoria.idCategoria, categoria);
    }
    return [...opciones.values()];
  }

  private cargar(silencioso = false) {
    this.consulta?.unsubscribe();
    if (!silencioso) this.errorLista = '';
    this.cargando = !!this.idSede;
    this.cargaSilenciosa = silencioso;
    if (!this.idSede) return;
    this.consulta = this.api.getCuposExtra(this.idSede).pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: cupos => {
        this.cupos = cupos;
        this.errorLista = '';
        this.pagina = Math.min(this.pagina, this.totalPaginas);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        if (!silencioso) this.errorLista = 'No se pudieron consultar los cupos extra.';
        this.cargando = false;
        this.cdr.markForCheck();
      }
    });
  }

  protected fechaBloqueada(fecha: string): boolean {
    if (!fecha) return false;
    const dia = new Date(`${fecha}T00:00:00Z`).getUTCDay();
    return dia === 0 || dia === 6 || this.diasInhabiles.some(cierre =>
      (cierre.idSede == null || cierre.idSede === this.idSede) && cierre.fecha.slice(0, 10) === fecha);
  }

  protected cambiarPeriodo([desde, hasta]: string[]) {
    this.desde = desde;
    this.hasta = hasta;
    this.pagina = 1;
  }

  protected estado(cupo: CupoExtraListado) {
    if (!cupo.activo) return 'Desactivado';
    if (cupo.fecha < this.hoy) return 'Vencido';
    return this.fechaBloqueada(cupo.fecha) || cupo.diaInhabil ? 'Bloqueado' : 'Activo';
  }

  protected get cuposActivos() { return this.cupos.filter(cupo => this.estado(cupo) === 'Activo').length; }

  protected horario(cupo: CupoExtraListado) {
    const inicio = cupo.horaInicio.slice(0, 5);
    return cupo.horaEspecifica ? `${inicio} (hora específica)` : `${inicio} a ${cupo.horaFin.slice(0, 5)}`;
  }

  private filtrar(desde: string, hasta: string) {
    return this.cupos.filter(cupo => enPeriodo(cupo.fecha, desde, hasta) &&
      (!this.estadoFiltro || this.estado(cupo) === this.estadoFiltro));
  }

  protected get cuposFiltrados() { return this.filtrar(this.desde, this.hasta); }
  protected get totalPaginas() { return Math.max(1, Math.ceil(this.cuposFiltrados.length / this.porPagina)); }
  protected get cuposVisibles() { return this.cuposFiltrados.slice((this.pagina - 1) * this.porPagina, this.pagina * this.porPagina); }

  protected prepararReporte([desde, hasta]: string[]) {
    const filas = this.filtrar(desde, hasta);
    if (!filas.length) {
      this.alertas.mostrarAlerta('Sin resultados', 'No hay cupos extra para el reporte con estos filtros.', 'info');
      return;
    }
    const fecha = (iso: string) => iso.split('-').reverse().join('/');
    this.reporte.emit({
      filtros: [`Sede: ${filas[0].sede}`, `Desde: ${desde ? fecha(desde) : 'Inicio'}`,
        `Hasta: ${hasta ? fecha(hasta) : 'Última fecha'}`, `Estado: ${this.estadoFiltro || 'Todos'}`],
      filas: filas.map(cupo => [cupo.sede, cupo.categoria, fecha(cupo.fecha), this.horario(cupo),
        `${cupo.duracionMinutos} min`, `x${cupo.citasPorHorario}`, `${cupo.usadas} / ${cupo.cupoExtra}`, cupo.creadoPor, this.estado(cupo)])
    });
  }

  protected heredarAgenda(id: number) {
    const categoria = this.categoriasActivas.find(c => c.idCategoria === id);
    if (categoria) {
      this.form.duracionMinutos = categoria.duracionMinutos > 0 ? categoria.duracionMinutos : 30;
      this.form.citasPorHorario = Math.min(4, Math.max(1, categoria.citasPorHorario || 1));
    }
  }

  protected crear() {
    if (this.guardando) return;
    const datos = { ...this.form, idSede: this.idSede };
    if (this.fechaBloqueada(datos.fecha)) {
      this.alertas.mostrarAlerta('Fecha no disponible', MENSAJE_FECHA_BLOQUEADA, 'warning');
      return;
    }
    if (!this.categoriasActivas.some(c => c.idCategoria === datos.idCategoria) || !datos.fecha || datos.fecha < this.hoy ||
        !datos.horaInicio ||
        !Number.isInteger(datos.duracionMinutos) || datos.duracionMinutos < 1 || datos.duracionMinutos > 1440 ||
        !Number.isInteger(datos.citasPorHorario) || datos.citasPorHorario < 1 || datos.citasPorHorario > 4 ||
        !Number.isInteger(datos.cupoExtra) || datos.cupoExtra < 1 || datos.cupoExtra > 2147483647) {
      this.alertas.mostrarAlerta('Revisa el cupo extra', 'Completa la categoría, fecha, horario, duración y cantidad de citas.', 'warning');
      return;
    }
    if (!datos.horaEspecifica && (!datos.horaFin || datos.horaInicio >= datos.horaFin)) {
      this.alertas.mostrarAlerta('Revisa el horario', 'La hora de fin debe ser posterior a la hora de inicio (verifica a. m. y p. m.).', 'warning');
      return;
    }
    if (datos.horaEspecifica && datos.cupoExtra > datos.citasPorHorario) {
      this.alertas.mostrarAlerta('Revisa el cupo extra', 'En una hora específica, el cupo no puede superar el multiplicador de citas.', 'warning');
      return;
    }
    this.guardar({ ...datos, horaInicio: `${datos.horaInicio}:00`, horaFin: datos.horaEspecifica ? null : `${datos.horaFin}:00` });
  }

  private guardar(datos: DatosCupoExtra) {
    if (this.guardando || datos.idSede !== this.idSede) return;
    this.guardando = true;
    this.api.crearCupoExtra(datos).pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: ({ mensaje }) => {
        this.guardando = false;
        if (datos.idSede === this.idSede) {
          this.form = this.formularioInicial();
          this.cargar();
        }
        this.cdr.markForCheck();
        this.alertas.mostrarAlerta('Cupo habilitado', mensaje, 'success');
      },
      error: error => {
        this.guardando = false;
        this.cdr.markForCheck();
        const mensaje = error.error?.mensaje || 'No se pudo habilitar el cupo extra.';
        this.alertas.mostrarAlerta('Cupo extra', mensaje, 'warning');
      }
    });
  }

  protected desactivar(cupo: CupoExtraListado) {
    const sede = this.idSede;
    this.alertas.mostrarConfirmacion('¿Desactivar cupo extra?', 'Las citas ya agendadas se conservan y el cupo deja de ofrecer nuevos horarios.', () => {
      if (this.guardando || sede !== this.idSede) return;
      this.guardando = true;
      this.api.desactivarCupoExtra(cupo.idCupoExtra).pipe(takeUntilDestroyed(this.destruir)).subscribe({
        next: ({ mensaje }) => {
          this.guardando = false;
          this.cargar();
          this.alertas.mostrarAlerta('Cupo desactivado', mensaje, 'success');
        },
        error: error => {
          this.guardando = false;
          this.cdr.markForCheck();
          this.alertas.mostrarAlerta('Cupo extra', error.error?.mensaje || 'No se pudo desactivar el cupo.', 'error');
        }
      });
    });
  }

  private formularioInicial(): DatosCupoExtra {
    return { idSede: this.idSede, idCategoria: 0, fecha: '', horaInicio: '', horaFin: null, horaEspecifica: false,
      duracionMinutos: 30, citasPorHorario: 1, cupoExtra: 1 };
  }
}
