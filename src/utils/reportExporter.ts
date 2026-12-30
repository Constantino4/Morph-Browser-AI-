import type { EcosystemReportItem } from '../types/ecosystem';
import { sanitizeExportFilename, serializeReportToCsv } from './ecosystemHelpers';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

export function exportReportAsCsv(report: EcosystemReportItem): string {
  const csv = serializeReportToCsv(report);
  const filename = sanitizeExportFilename(report.title, 'csv');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
  return filename;
}

export async function exportReportAsPdf(report: EcosystemReportItem): Promise<string> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableMod.default;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 52;

  const ensureSpace = (needed = 40) => {
    if (y + needed > pageHeight - 54) {
      doc.addPage();
      y = 50;
    }
  };

  const writeSectionHeading = (label: string) => {
    ensureSpace(44);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(15, 23, 42);
    doc.text(label, margin, y);
    y += 6;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.75);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const writeParagraph = (text: string, fontSize = 10, color: [number, number, number] = [51, 65, 85]) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(clean, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(16);
      doc.text(line, margin, y);
      y += fontSize * 1.45;
    }
    y += 6;
  };

  // Header brand line
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(37, 99, 235);
  doc.text('MORPH BROWSER AI  ·  RELATÓRIO PROFISSIONAL', margin, y);
  y += 22;

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(report.title || 'Relatório', maxWidth) as string[];
  for (const line of titleLines) {
    ensureSpace(26);
    doc.text(line, margin, y);
    y += 24;
  }

  // Meta line
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  const dateStr = new Date(report.updatedAtMs || report.createdAtMs || Date.now()).toLocaleDateString('pt-PT', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const originStr = report.originName ? ` · Origem: ${report.originName}` : '';
  doc.text(`Gerado em ${dateStr}${originStr}`, margin, y);
  y += 20;

  if (report.objective) {
    writeSectionHeading('Objetivo da Pesquisa');
    writeParagraph(report.objective);
  }

  if (report.executiveSummary) {
    writeSectionHeading('Resumo Executivo');
    writeParagraph(report.executiveSummary);
  }

  if (report.collectedInfo.length > 0) {
    writeSectionHeading('Informações Recolhidas');
    for (const sec of report.collectedInfo) {
      ensureSpace(32);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(30, 41, 59);
      doc.text(sec.heading, margin, y);
      y += 14;
      writeParagraph(sec.content);
    }
  }

  if (report.comparisons.length > 0) {
    writeSectionHeading('Comparações');
    autoTable(doc, {
      startY: y,
      head: [['Item', 'Pontos Fortes', 'Limitações / Riscos', 'Notas']],
      body: report.comparisons.map((c) => [
        c.name,
        c.pros.join('; ') || '—',
        c.cons.join('; ') || '—',
        c.notes || c.highlights.join('; ') || '—',
      ]),
      margin: { left: margin, right: margin },
      styles: { fontSize: 8.5, cellPadding: 6, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.4 },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 18;
  }

  for (const tbl of report.tables) {
    if (!tbl.columns.length) continue;
    writeSectionHeading(tbl.title || 'Tabela de Dados');
    autoTable(doc, {
      startY: y,
      head: [tbl.columns],
      body: tbl.rows.map((r) => tbl.columns.map((_, idx) => r[idx] ?? '—')),
      margin: { left: margin, right: margin },
      styles: { fontSize: 8.5, cellPadding: 5.5, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.4 },
      headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 18;
  }

  if (report.conclusions.length > 0) {
    writeSectionHeading('Conclusões');
    for (const item of report.conclusions) {
      writeParagraph(`• ${item}`);
    }
  }

  if (report.recommendations.length > 0) {
    writeSectionHeading('Recomendações');
    for (const item of report.recommendations) {
      writeParagraph(`• ${item}`);
    }
  }

  if (report.sources.length > 0) {
    writeSectionHeading('Fontes Consultadas');
    autoTable(doc, {
      startY: y,
      head: [['Título', 'Endereço (URL)']],
      body: report.sources.map((s) => [s.title || s.domain || 'Fonte', s.url]),
      margin: { left: margin, right: margin },
      styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: [71, 85, 105], textColor: [255, 255, 255], fontStyle: 'bold' },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 16;
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text('Morph Browser AI', margin, pageHeight - 24);
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - margin, pageHeight - 24, { align: 'right' });
  }

  const filename = sanitizeExportFilename(report.title, 'pdf');
  doc.save(filename);
  return filename;
}

export async function exportReportAsDocx(report: EcosystemReportItem): Promise<string> {
  const {
    AlignmentType,
    Document,
    HeadingLevel,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');
  const children: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = [];

  children.push(
    new Paragraph({
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: 'MORPH BROWSER AI · RELATÓRIO PROFISSIONAL',
          bold: true,
          size: 18,
          color: '2563EB',
        }),
      ],
    })
  );

  children.push(
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 140 },
      children: [new TextRun({ text: report.title || 'Relatório', bold: true, size: 36, color: '0F172A' })],
    })
  );

  const dateStr = new Date(report.updatedAtMs || report.createdAtMs || Date.now()).toLocaleDateString('pt-PT', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  children.push(
    new Paragraph({
      spacing: { after: 240 },
      children: [
        new TextRun({
          text: `Gerado em ${dateStr}${report.originName ? ` · Origem: ${report.originName}` : ''}`,
          size: 18,
          color: '64748B',
        }),
      ],
    })
  );

  const addHeading = (text: string) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 260, after: 120 },
        children: [new TextRun({ text, bold: true, size: 26, color: '0F172A' })],
      })
    );
  };

  const addBody = (text: string) => {
    for (const line of String(text || '').split('\n')) {
      if (!line.trim()) continue;
      children.push(
        new Paragraph({
          spacing: { after: 90 },
          children: [new TextRun({ text: line.trim(), size: 21, color: '334155' })],
        })
      );
    }
  };

  const makeTable = (headers: string[], rows: string[][]) => {
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: headers.map(
            (h) =>
              new TableCell({
                shading: { fill: '0F172A' },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    children: [new TextRun({ text: h, bold: true, color: 'FFFFFF', size: 19 })],
                  }),
                ],
              })
          ),
        }),
        ...rows.map(
          (r) =>
            new TableRow({
              children: headers.map(
                (_, i) =>
                  new TableCell({
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: String(r[i] ?? '—'), size: 19, color: '1E293B' })],
                      }),
                    ],
                  })
              ),
            })
        ),
      ],
    });
  };

  if (report.objective) {
    addHeading('Objetivo da Pesquisa');
    addBody(report.objective);
  }
  if (report.executiveSummary) {
    addHeading('Resumo Executivo');
    addBody(report.executiveSummary);
  }
  if (report.collectedInfo.length > 0) {
    addHeading('Informações Recolhidas');
    for (const sec of report.collectedInfo) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 160, after: 80 },
          children: [new TextRun({ text: sec.heading, bold: true, size: 23, color: '1E293B' })],
        })
      );
      addBody(sec.content);
    }
  }
  if (report.comparisons.length > 0) {
    addHeading('Comparações');
    children.push(
      makeTable(
        ['Item', 'Pontos Fortes', 'Limitações / Riscos', 'Notas'],
        report.comparisons.map((c) => [
          c.name,
          c.pros.join('; ') || '—',
          c.cons.join('; ') || '—',
          c.notes || c.highlights.join('; ') || '—',
        ])
      )
    );
  }
  for (const tbl of report.tables) {
    if (!tbl.columns.length) continue;
    addHeading(tbl.title || 'Tabela de Dados');
    children.push(makeTable(tbl.columns, tbl.rows));
  }
  if (report.conclusions.length > 0) {
    addHeading('Conclusões');
    for (const item of report.conclusions) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 70 },
          children: [new TextRun({ text: item, size: 21, color: '334155' })],
        })
      );
    }
  }
  if (report.recommendations.length > 0) {
    addHeading('Recomendações');
    for (const item of report.recommendations) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 70 },
          children: [new TextRun({ text: item, size: 21, color: '334155' })],
        })
      );
    }
  }
  if (report.sources.length > 0) {
    addHeading('Fontes Consultadas');
    children.push(
      makeTable(
        ['Título', 'URL'],
        report.sources.map((s) => [s.title || s.domain || 'Fonte', s.url])
      )
    );
  }

  const wordDoc = new Document({
    sections: [{ properties: {}, children }],
  });
  const blob = await Packer.toBlob(wordDoc);
  const filename = sanitizeExportFilename(report.title, 'docx');
  triggerDownload(blob, filename);
  return filename;
}
