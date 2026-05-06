/**
 * Report Renderer module.
 * Manages DOM manipulation for tables and dashboards.
 */

import { formatCurrency, formatDate } from './utils.js';

export class ReportRenderer {
    constructor() {
        this.tables = {
            reconciliation: document.querySelector('#table-reconciliation tbody'),
            expenses: document.querySelector('#table-expenses tbody'),
            accounting: document.getElementById('accounting-container')
        };
        
        this.stats = {
            bankCount: document.getElementById('stat-bank-count'),
            excelCount: document.getElementById('stat-excel-count'),
            matchCount: document.getElementById('stat-match-count'),
            diffCount: document.getElementById('stat-diff-count'),
            totalBase: document.getElementById('total-base'),
            totalIeps: document.getElementById('total-ieps'),
            totalIva: document.getElementById('total-iva'),
            totalGeneral: document.getElementById('total-general')
        };
    }

    renderStats(stats) {
        this.stats.bankCount.innerText = stats.totalBank;
        this.stats.excelCount.innerText = stats.totalExcel;
        this.stats.matchCount.innerText = stats.reconciled;
        this.stats.diffCount.innerText = stats.discrepancies + stats.pendingBank;
    }

    renderReconciliation(results) {
        this.tables.reconciliation.innerHTML = '';
        
        results.forEach(res => {
            const row = document.createElement('tr');
            const bankData = res.bank || { fecha: '-', descripcion: 'N/A', cargo: 0 };
            const excelData = res.excel || { proveedor: 'Sin registro' };
            
            let statusClass = 'badge-danger';
            if (res.status === 'CONCILIADO') statusClass = 'badge-success';
            if (res.status === 'CONCILIADO_PARCIAL' || res.status === 'CONCILIADO_MULTIPLE') statusClass = 'badge-success';
            if (res.status === 'CONCILIADO_MANUAL') statusClass = 'badge-success'; 
            if (res.status === 'COMISION_BANCARIA') statusClass = 'badge-blue';
            if (res.status === 'DISCREPANCIA_FECHA') statusClass = 'badge-warning';

            const scoreBadge = res.score && res.score < 100 ? `<span style="font-size:9px; color:#aaa; margin-left:5px">(${res.score}%)</span>` : '';

            row.innerHTML = `
                <td>${bankData.fecha}</td>
                <td>${bankData.descripcion}</td>
                <td class="font-mono">${formatCurrency(bankData.cargo || bankData.abono || bankData.total)}</td>
                <td>${excelData.proveedor} ${res.status === 'CONCILIADO_MANUAL' ? '<i class="fas fa-user-edit text-accent" title="Conciliación manual"></i>' : ''}</td>
                <td><span class="badge ${statusClass}">${res.status.replace(/_/g, ' ')}</span>${scoreBadge}</td>
                <td><button class="btn-sm"><i class="fas fa-edit"></i></button></td>
            `;


            this.tables.reconciliation.appendChild(row);
        });
    }

    renderExpenses(expenses) {
        this.tables.expenses.innerHTML = '';

        let totals = { 
            total: 0, deductible: 0, nodeductible: 0,
            sub16_elec: 0, sub16_cash: 0,
            sub0_elec: 0, sub0_cash: 0,
            iva16_elec: 0, iva16_cash: 0
        };

        expenses.forEach((exp, idx) => {
            // Asignar deducible por defecto si no existe
            if (typeof exp.deducible === 'undefined') exp.deducible = true;

            const row = document.createElement('tr');
            if (exp.hasDuplicate) {
                row.classList.add('row-warning');
                row.title = 'ATENCIÓN: Este Folio Fiscal (UUID) está repetido en el archivo.';
            }

            const estatus = exp.estatus || (exp.tipo === 'A' ? 'DED 16%' : 'DED 0%');
            const isCash = exp.esEfectivo === true || estatus.includes('EFE') || (exp.formaPago && (String(exp.formaPago).includes('01') || String(exp.formaPago).toLowerCase().includes('efectivo')));
            
            totals.total += exp.total || 0;

            if (exp.deducible) {
                totals.deductible += exp.total || 0;
                if (isCash) {
                    totals.sub16_cash += exp.subtotal16 || 0;
                    totals.sub0_cash  += exp.subtotal0  || 0;
                    totals.iva16_cash += exp.iva16      || 0;
                } else {
                    totals.sub16_elec += exp.subtotal16 || 0;
                    totals.sub0_elec  += exp.subtotal0  || 0;
                    totals.iva16_elec += exp.iva16      || 0;
                }
            } else {
                totals.nodeductible += exp.total || 0;
            }

            let badgeColor = 'badge-success';
            if (estatus.includes('EFE'))               badgeColor = 'badge-warning';
            if (estatus.includes('0%') && !estatus.includes('16')) badgeColor = 'badge-info';
            if (estatus.includes('16 Y 0'))            badgeColor = 'badge-blue';
            if (!exp.deducible)                        badgeColor = 'badge-danger'; // Sobrescribir color si no es deducible

            row.innerHTML = `
                <td>${idx + 1} ${exp.hasDuplicate ? '<i class="fas fa-copy text-warning"></i>' : ''}</td>
                <td class="font-mono">5201-0021</td>
                <td>${exp.proveedor}</td>
                <td class="font-mono">${formatCurrency(exp.subtotal16 || 0)}</td>
                <td class="font-mono">${formatCurrency(exp.iva16 || 0)}</td>
                <td class="font-mono">${formatCurrency(exp.subtotal0 || 0)}</td>
                <td class="font-mono" style="font-weight:700">${formatCurrency(exp.total)}</td>
                <td><span class="badge ${badgeColor}" style="font-size:10px;white-space:nowrap">${!exp.deducible ? 'NO DEDUCIBLE' : (estatus || exp.tipo)}</span></td>
                <td>
                    <select class="deducibilidad-toggle" data-index="${idx}" style="font-size:10px; padding:2px; border:1px solid var(--border); border-radius:4px; outline:none;">
                        <option value="true" ${exp.deducible ? 'selected' : ''}>Deducible</option>
                        <option value="false" ${!exp.deducible ? 'selected' : ''}>No Deducible</option>
                    </select>
                </td>
            `;
            this.tables.expenses.appendChild(row);
        });

        // --- Tfoot totales de tabla ---
        document.getElementById('total-base').innerText    = formatCurrency(totals.sub16_elec + totals.sub16_cash);
        document.getElementById('total-iva').innerText     = formatCurrency(totals.iva16_elec + totals.iva16_cash);
        document.getElementById('total-ieps').innerText    = formatCurrency(totals.sub0_elec + totals.sub0_cash);
        document.getElementById('total-general').innerText = formatCurrency(totals.total);

        // --- Panel resumen superior ---
        const sumTotal   = document.getElementById('sum-total-general');
        
        if (sumTotal)  sumTotal.innerText  = formatCurrency(totals.total);
        
        // Desglose
        const elSub16Elec = document.getElementById('sum-subtotal16-elec');
        const elSub16Cash = document.getElementById('sum-subtotal16-cash');
        const elIva16Elec = document.getElementById('sum-iva16-elec');
        const elIva16Cash = document.getElementById('sum-iva16-cash');
        const elSub0Elec  = document.getElementById('sum-subtotal0-elec');
        const elSub0Cash  = document.getElementById('sum-subtotal0-cash');
        const elDeduct    = document.getElementById('sum-total-deductible');
        const elNoDeduct  = document.getElementById('sum-total-nodeductible');

        if (elSub16Elec) elSub16Elec.innerText = formatCurrency(totals.sub16_elec);
        if (elSub16Cash) elSub16Cash.innerText = formatCurrency(totals.sub16_cash);
        if (elIva16Elec) elIva16Elec.innerText = formatCurrency(totals.iva16_elec);
        if (elIva16Cash) elIva16Cash.innerText = formatCurrency(totals.iva16_cash);
        if (elSub0Elec)  elSub0Elec.innerText  = formatCurrency(totals.sub0_elec);
        if (elSub0Cash)  elSub0Cash.innerText  = formatCurrency(totals.sub0_cash);
        if (elDeduct)    elDeduct.innerText    = formatCurrency(totals.deductible);
        if (elNoDeduct)  elNoDeduct.innerText  = formatCurrency(totals.nodeductible);

        // Mantener compatibilidad con stats legacy (totalBase/totalIeps/totalIva)
        if (this.stats.totalBase)    this.stats.totalBase.innerText    = formatCurrency(totals.subtotal16);
        if (this.stats.totalIeps)    this.stats.totalIeps.innerText    = formatCurrency(totals.subtotal0);
        if (this.stats.totalIva)     this.stats.totalIva.innerText     = formatCurrency(totals.iva16);
        if (this.stats.totalGeneral) this.stats.totalGeneral.innerText = formatCurrency(totals.total);
    }

    renderAccounting(entries) {
        this.tables.accounting.innerHTML = '';
        
        // Render Individual entries
        entries.individual.forEach(entry => {
            this.tables.accounting.appendChild(this.createPolizaCard(entry));
        });

        // Render Summary entry
        if (entries.summary) {
            const summaryCard = this.createPolizaCard(entries.summary);
            summaryCard.classList.add('summary-highlight');
            this.tables.accounting.appendChild(summaryCard);
        }
    }

    createPolizaCard(entry) {
        const card = document.createElement('div');
        card.className = 'poliza-card';
        
        const isSummary = entry.isSummary;

        // Tabla de detalle de CFDIs (solo para póliza resumen de efectivo)
        let cfdiDetailHTML = '';
        if (isSummary && entry.expenses && entry.expenses.length > 0) {
            const rows = entry.expenses.map((exp, i) => `
                <tr>
                    <td style="color:var(--text-muted);font-size:11px">${i + 1}</td>
                    <td style="font-size:11px">${exp.proveedor}</td>
                    <td class="font-mono" style="font-size:11px;color:var(--text-muted)">${exp.uuid || '—'}</td>
                    <td style="font-size:11px">${exp.fecha || ''}</td>
                    <td class="font-mono" style="font-size:11px;font-weight:700">${formatCurrency(exp.total)}</td>
                    <td style="font-size:10px">
                        <span class="badge ${exp.estatus && exp.estatus.includes('0%') && !exp.estatus.includes('16') ? 'badge-info' : 'badge-warning'}" 
                              style="font-size:9px">${exp.estatus || 'EFE'}</span>
                    </td>
                </tr>
            `).join('');

            cfdiDetailHTML = `
                <div style="margin-top:18px;border-top:1px solid var(--border);padding-top:14px">
                    <div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:10px">
                        <i class="fas fa-list-ul" style="margin-right:6px"></i>CFDIs que integran esta póliza (${entry.expenses.length})
                    </div>
                    <table style="font-size:11px">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Proveedor</th>
                                <th>UUID / Folio Fiscal</th>
                                <th>Fecha</th>
                                <th>Total</th>
                                <th>Estatus</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            `;
        }
        
        card.innerHTML = `
            <div class="poliza-header">
                <div class="poliza-title">${isSummary ? 'PÓLIZA DE EGRESOS (RESUMEN EFECTIVO)' : 'PÓLIZA DE EGRESOS'}</div>
                <div class="poliza-ref">${entry.uuid || 'GENERIC-REF'} | ${entry.fecha}</div>
            </div>
            <div class="poliza-concept" style="margin-bottom: 15px; font-size: 13px; font-weight: 600;">
                CONCEPTO: ${entry.proveedor}
            </div>
            <table>
                <thead>
                    <tr>
                        <th>Cuenta</th>
                        <th>Nombre de Cuenta</th>
                        <th>Debe</th>
                        <th>Haber</th>
                        <th>Tipo</th>
                    </tr>
                </thead>
                <tbody>
                    ${entry.lines.map(line => `
                        <tr>
                            <td class="font-mono">${line.cuenta}</td>
                            <td>${line.nombre}</td>
                            <td class="font-mono">${line.debe > 0 ? formatCurrency(line.debe) : ''}</td>
                            <td class="font-mono">${line.haber > 0 ? formatCurrency(line.haber) : ''}</td>
                            <td><span style="font-size:10px">${line.tipo || ''}</span></td>
                        </tr>
                    `).join('')}
                </tbody>
                <tfoot>
                    <tr style="border-top: 1px solid var(--border); font-weight: 700;">
                        <td colspan="2" style="text-align: right">TOTAL</td>
                        <td class="font-mono">${formatCurrency(entry.total)}</td>
                        <td class="font-mono">${formatCurrency(entry.total)}</td>
                        <td></td>
                    </tr>
                </tfoot>
            </table>
            ${cfdiDetailHTML}
        `;
        return card;
    }

    exportToExcel(data, filename) {
        const worksheet = XLSX.utils.json_to_sheet(data);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Reporte");
        XLSX.writeFile(workbook, `${filename}.xlsx`);
    }

    prepareReconciliationExport(results) {
        return results.map(res => ({
            'Fecha': res.bank ? res.bank.fecha : (res.excel ? res.excel.fecha : '-'),
            'Concepto Banco': res.bank ? res.bank.descripcion : 'N/A',
            'Monto Banco': res.bank ? res.bank.cargo || res.bank.total : 0,
            'Proveedor Excel': res.excel ? res.excel.proveedor : 'Sin registro',
            'Monto Excel': res.excel ? res.excel.total : 0,
            'Estado': res.status,
            'Notas': res.notes || ''
        }));
    }

    prepareExpensesExport(expenses) {
        return expenses.map(exp => ({
            'UUID': exp.uuid,
            'Fecha': exp.fecha,
            'Proveedor': exp.proveedor,
            'Subtotal 16%': exp.subtotal16,
            'IVA 16%': exp.iva16,
            'Subtotal 0%': exp.subtotal0,
            'IEPS': exp.ieps,
            'Total': exp.total,
            'Forma de Pago': exp.formaPago,
            'Tipo': exp.tipo,
            'Duplicado': exp.hasDuplicate ? 'SÍ' : 'NO'
        }));
    }
}

