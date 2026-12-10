import jsPDF from 'jspdf';
import qrcode from 'qrcode-generator';

export interface DatosAcuse {
  folio: string;
  ciudadano?: string | null;
  curp?: string | null;
  tramite: string;
  fecha: string;
  hora: string;
  sede?: string;
  costo: number;
  cuotaAdicional?: number;
  requisitos?: string | null;
}

const verde = [5, 90, 28] as const;

function cargarLogo(): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const imagen = new Image();
    imagen.onload = () => resolve(imagen);
    imagen.onerror = () => resolve(null);
    imagen.src = 'images/Sin_titulo.png';
  });
}

function dibujarQr(doc: jsPDF, folio: string, x: number, y: number, lado: number) {
  const url = new URL('/buscar', window.location.origin);
  url.searchParams.set('folio', folio);
  const qr = qrcode(0, 'M');
  qr.addData(url.href);
  qr.make();

  const modulos = qr.getModuleCount();
  const margen = 4;
  const paso = lado / (modulos + margen * 2);
  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, lado, lado, 'F');
  doc.setFillColor(0, 0, 0);
  for (let fila = 0; fila < modulos; fila++) {
    for (let columna = 0; columna < modulos; columna++) {
      if (qr.isDark(fila, columna)) {
        doc.rect(x + (columna + margen) * paso, y + (fila + margen) * paso, paso, paso, 'F');
      }
    }
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(50);
  doc.text('Escanea para verificar\nautenticidad', x + lado / 2, y + lado + 1, { align: 'center' });
}

export async function descargarAcuseCita(cita: DatosAcuse): Promise<void> {
  const logo = await cargarLogo();
  const doc = new jsPDF();
  if (logo) {
    doc.addImage(logo, 'PNG', 15, 10, 180, 25);
  } else {
    doc.setFillColor(...verde);
    doc.rect(0, 0, 210, 30, 'F');
    doc.setTextColor(255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Poder Ejecutivo del Estado de San Luis Potosí', 105, 12, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.text('Dirección del Registro Civil', 105, 20, { align: 'center' });
  }

  const tituloY = logo ? 45 : 40;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(0);
  doc.text('Acuse Oficial de Cita Agendada', 105, tituloY, { align: 'center' });

  const fichaY = tituloY + 9;
  let y = fichaY + 9;
  doc.setFontSize(12);
  doc.setTextColor(...verde);
  doc.text(`Folio: ${cita.folio}`, 20, y);
  y += 7;

  const campo = (texto: string) => {
    const lineas: string[] = doc.splitTextToSize(texto, 126);
    doc.text(lineas, 20, y);
    y += lineas.length * 4.8 + 1.2;
  };
  const nombre = cita.ciudadano?.trim() || (cita.curp ? `CURP: ${cita.curp}` : 'Sin nombre registrado');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(50);
  campo(`Ciudadano/a: ${nombre}`);
  campo(`Trámite: ${cita.tramite}`);
  campo(`Fecha y hora: ${cita.fecha} a las ${cita.hora} hrs`);
  if (cita.sede) campo(`Sede: ${cita.sede}`);
  const cuota = cita.cuotaAdicional ?? 0;
  doc.setFont('helvetica', 'bold');
  campo(`Total: $${(cita.costo + cuota).toFixed(2)}`);
  if (cuota > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    campo(`Precio base: $${cita.costo.toFixed(2)} + Trámite de enlace: $${cuota.toFixed(2)}`);
  }

  dibujarQr(doc, cita.folio, 151, fichaY + 3, 40);
  const finFicha = Math.max(fichaY + 53, y + 1);
  doc.setDrawColor(...verde);
  doc.setLineWidth(0.5);
  doc.rect(15, fichaY, 180, finFicha - fichaY);
  y = finFicha + 13;

  const seccion = (titulo: string, texto: string, color: readonly [number, number, number]) => {
    const finPagina = doc.internal.pageSize.getHeight() - 16;
    if (y + 14 > finPagina) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...color);
    doc.text(titulo, 15, y);
    y += 7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(50);
    const lineas: string[] = doc.splitTextToSize(texto, 180);
    for (const linea of lineas) {
      if (y > finPagina) {
        doc.addPage();
        y = 18;
      }
      doc.text(linea, 15, y);
      y += 4.5;
    }
    y += 8;
  };
  seccion('Requisitos del Trámite:', cita.requisitos?.replace(/•/g, '- ') || 'Consulte requisitos en ventanilla.', verde);
  seccion('Avisos Importantes y Penalización:',
    '- El trámite es estrictamente personal. Es obligatorio presentar Identificación Oficial (ID) vigente.\n'
    + '- Si agenda una cita y no asiste, el sistema le impedirá agendar un nuevo trámite durante una semana.',
    [230, 0, 100]);

  doc.save(`Acuse_Cita_${cita.folio}.pdf`);
}
