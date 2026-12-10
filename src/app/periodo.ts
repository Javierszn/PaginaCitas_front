import {Component,Input,Output,EventEmitter} from '@angular/core';
import {FormsModule} from '@angular/forms';
@Component({selector:'rc-periodo',standalone:true,imports:[FormsModule],styles:[`
:host{display:block;width:100%;margin-bottom:.7rem}
:host(.periodo-en-barra){margin-bottom:0}
section{display:flex;gap:.7rem;align-items:end;flex-wrap:wrap}
label{font-size:.8rem;font-weight:600;flex:1 1 145px;max-width:240px}
:host(.periodo-en-barra) label{flex-basis:120px;max-width:175px;min-width:0}
input,select{margin-top:.3rem;min-height:40px}
`],template:`
<section>
<label>Consultar por<select class="form-select" [(ngModel)]="modo" (change)="cambiar()"><option>Día</option><option>Intervalo</option><option>Todas las fechas</option></select></label>
@if(modo==='Día'){<label>Fecha<input type="date" class="form-control" [(ngModel)]="dia" (change)="emitir()"></label>}
@if(modo==='Intervalo'){
<label>Desde<input type="date" class="form-control" [(ngModel)]="a"></label>
<label>Hasta<input type="date" class="form-control" [(ngModel)]="b"></label>
<button class="btn btn-success" [disabled]="!a||!b||a>b" (click)="emitir()">Aplicar intervalo</button>
@if(a&&b&&a>b){<small class="text-danger">El final debe ser igual o posterior al inicio.</small>}
}
<ng-content select="[periodo-filtro]"></ng-content>
<button class="btn btn-success fw-bold" (click)="modo='Todas las fechas';dia=a=b='';limpiar.emit();emitir()">Limpiar filtros</button>
<ng-content select="[periodo-accion]"></ng-content>
</section>
@if(modo==='Intervalo' && (a!==inicio || b!==fin)){<small>Aplica el intervalo para actualizar los resultados.</small>}
`})
export class PeriodoComponent{
 @Input() inicio=''; @Input() fin='';
 @Output() cambio=new EventEmitter<string[]>(); @Output() limpiar=new EventEmitter<void>();
 modo='Todas las fechas';dia='';a='';b='';
 ngOnInit() {
   this.dia = this.inicio;
   if (this.inicio && this.inicio === this.fin) {
     this.modo = 'Día';
   } else if (this.inicio || this.fin) {
     this.modo = 'Intervalo';
     this.a = this.inicio;
     this.b = this.fin;
   }
 }
 cambiar() {
   if (this.modo === 'Intervalo') {
     this.a = this.inicio;
     this.b = this.fin;
   } else {
     this.emitir();
   }
 }
 emitir(){this.cambio.emit(this.modo==='Día'?[this.dia,this.dia]:this.modo==='Intervalo'?[this.a,this.b]:['',''])}
}

@Component({selector:'rc-pdf',standalone:true,imports:[FormsModule],template:`
<button class="btn btn-success fw-bold" (click)="a=inicio;b=fin;modal.showModal()">PDF</button>
<dialog #modal style="width:min(92vw,400px);border:none;border-radius:16px;padding:24px">
<h5>Periodo del reporte</h5><p>Se conservan los demás filtros del panel. Deja las fechas vacías para incluir todos los días.</p>
<label class="d-block mb-2">Desde<input class="form-control" type="date" [(ngModel)]="a"></label>
<label class="d-block mb-3">Hasta<input class="form-control" type="date" [(ngModel)]="b"></label>
@if(b && a>b){<p class="text-danger">Revisa la fecha final.</p>}
<button class="btn btn-outline-secondary me-2" (click)="modal.close()">Cancelar</button>
<button class="btn btn-success" [disabled]="!!b && a>b" (click)="modal.close();pdf.emit([a,b])">Descargar PDF</button>
</dialog>`})
export class PdfComponent{
 @Input() inicio='';@Input() fin='';a='';b='';
 @Output() pdf=new EventEmitter<string[]>();
}
