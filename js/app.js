/**
 * Main Application Orchestrator.
 * Connects UI events with data processing logic.
 */

import { FileHandler } from './fileHandler.js';
import { ExcelParser } from './excelParser.js';
import { BankParser } from './bankParser.js';
import { OCRProcessor } from './ocrProcessor.js';
import { ReconciliationEngine } from './reconciliationEngine.js';
import { AccountingGenerator } from './accountingGenerator.js';
import { ReportRenderer } from './reportRenderer.js';
import { getMonthName, detectMonthFromData } from './utils.js';

class App {
    constructor() {
        // Table Expenses Deductibility Listener
        document.getElementById('table-expenses').addEventListener('change', (e) => {
            if (e.target.classList.contains('deducibilidad-toggle')) {
                const index = parseInt(e.target.getAttribute('data-index'));
                const isDeductible = e.target.value === 'true';
                
                if (this.excelData && this.excelData[index]) {
                    this.excelData[index].deducible = isDeductible;
                    
                    // Re-render expenses summary
                    this.reportRenderer.renderExpenses(this.excelData);
                    
                    // Re-generate accounting entries with new deductibility rules
                    const accountingEntries = this.accountingGenerator.generate(this.excelData);
                    this.reportRenderer.renderAccounting(accountingEntries);
                }
            }
        });

        // Initialize Components
        this.fileHandler = new FileHandler();
        this.excelParser = new ExcelParser();
        this.bankParser = new BankParser();
        this.ocrProcessor = new OCRProcessor();
        this.reconciliationEngine = new ReconciliationEngine(2);
        this.accountingGenerator = new AccountingGenerator();
        this.reportRenderer = new ReportRenderer();

        // State
        this.bankData = [];
        this.excelData = [];
        this.reconciliationResults = [];

        this.init();
    }

    init() {
        this.bindEvents();
        this.fileHandler.setupDragAndDrop('drop-bank', 'drop-excel', (file, type) => {
            console.log(`Archivo cargado: ${file.name} (${type})`);
        });
        
        // Cargar datos previos si existen
        this.loadFromLocalStorage();
    }

    bindEvents() {
        // Navigation
        const navItems = document.querySelectorAll('.nav-item');
        navItems.forEach(item => {
            item.addEventListener('click', () => {
                const targetPageId = item.getAttribute('data-target');
                this.switchPage(targetPageId, item);
            });
        });

        // File Inputs
        document.getElementById('bankFile').addEventListener('change', (e) => {
            this.fileHandler.handleFile(e.target.files, 'bank');
        });
        document.getElementById('excelFile').addEventListener('change', (e) => {
            this.fileHandler.handleFile(e.target.files[0], 'excel');
        });

        // Process Button
        document.getElementById('btn-process').addEventListener('click', () => this.process());
        
        // Export Buttons
        document.getElementById('btn-export-reconciliation').addEventListener('click', () => {
            const data = this.reportRenderer.prepareReconciliationExport(this.reconciliationResults);
            this.reportRenderer.exportToExcel(data, `Conciliacion_${document.querySelector('#current-period span').innerText}`);
        });

        document.getElementById('btn-export-expenses').addEventListener('click', () => {
            const data = this.reportRenderer.prepareExpensesExport(this.excelData);
            this.reportRenderer.exportToExcel(data, `Listado_Gastos_${document.querySelector('#current-period span').innerText}`);
        });

        // Reset Data
        const brand = document.querySelector('.brand');
        brand.style.cursor = 'pointer';
        brand.title = 'Click para reiniciar datos';
        brand.addEventListener('click', () => {
            Swal.fire({
                title: '¿Reiniciar datos?',
                text: 'Se borrarán todos los datos locales almacenados.',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#FF2D78',
                cancelButtonColor: '#6B7D93',
                confirmButtonText: 'Sí, borrar',
                cancelButtonText: 'Cancelar'
            }).then((result) => {
                if (result.isConfirmed) {
                    localStorage.clear();
                    location.reload();
                }
            });
        });

        // Filter expenses by payment method
        document.getElementById('filter-payment-method').addEventListener('change', (e) => {
            this.applyExpenseFilter(e.target.value);
        });
        document.getElementById('btn-cancel-manual').onclick = () => this.closeManualModal();
        document.getElementById('btn-confirm-manual').onclick = () => this.confirmManualMatch();
        
        document.getElementById('search-bank').oninput = (e) => this.filterManualList('bank', e.target.value);
        document.getElementById('search-excel').oninput = (e) => this.filterManualList('excel', e.target.value);
    }

    saveToLocalStorage() {
        const data = {
            bankData: this.bankData,
            excelData: this.excelData,
            reconciliationResults: this.reconciliationResults,
            auditLogs: this.auditLogs || [],
            period: document.querySelector('#current-period span').innerText
        };
        localStorage.setItem('sinergia_conciliador_data', JSON.stringify(data));
    }

    loadFromLocalStorage() {
        const saved = localStorage.getItem('sinergia_conciliador_data');
        if (saved) {
            try {
                const data = JSON.parse(saved);
                this.bankData = data.bankData || [];
                this.excelData = data.excelData || [];
                this.reconciliationResults = data.reconciliationResults || [];
                this.auditLogs = data.auditLogs || [];
                
                if (this.excelData.length > 0) {
                    document.querySelector('#current-period span').innerText = data.period || 'Detectado';
                    this.reconciliationEngine.results = this.reconciliationResults;
                    this.refreshUI();
                }
            } catch (e) {
                console.error("Error cargando localStorage", e);
            }
        }
    }

    refreshUI() {
        // Detect Period
        const monthIndex = detectMonthFromData(this.excelData);
        if (monthIndex !== null) {
            document.querySelector('#current-period span').innerText = getMonthName(monthIndex);
        }

        const accountingEntries = this.accountingGenerator.generate(this.excelData);
        this.reportRenderer.renderStats(this.reconciliationEngine.getStats());
        this.reportRenderer.renderReconciliation(this.reconciliationResults);
        this.reportRenderer.renderExpenses(this.excelData);
        this.reportRenderer.renderAccounting(accountingEntries);
        
        // Re-bind edit buttons
        document.querySelectorAll('.btn-sm').forEach((btn, idx) => {
            btn.onclick = () => this.openManualModal(this.reconciliationResults[idx]);
        });

        document.querySelectorAll('.nav-item').forEach(item => item.style.opacity = '1');
    }


    openManualModal(result) {
        this.currentManualMatch = { bank: null, excel: null };
        const modal = document.getElementById('modal-manual');
        modal.style.display = 'flex';
        
        this.renderManualLists();
    }

    closeManualModal() {
        document.getElementById('modal-manual').style.display = 'none';
    }

    renderManualLists() {
        const bankList = document.getElementById('list-unmatched-bank');
        const excelList = document.getElementById('list-unmatched-excel');
        
        const unmatchedBank = this.reconciliationResults.filter(r => r.status.includes('SIN_REGISTRO')).map(r => r.bank);
        const unmatchedExcel = this.reconciliationResults.filter(r => r.status === 'PENDIENTE_EN_BANCO').map(r => r.excel);

        bankList.innerHTML = unmatchedBank.map((b, i) => `
            <li onclick="app.selectManualItem('bank', ${i})">
                ${b.fecha} - ${b.descripcion.substring(0, 30)}... <strong>${formatCurrency(b.cargo || b.abono)}</strong>
            </li>
        `).join('');

        excelList.innerHTML = unmatchedExcel.map((e, i) => `
            <li onclick="app.selectManualItem('excel', ${i})">
                ${e.proveedor} - ${e.fecha} <strong>${formatCurrency(e.total)}</strong>
            </li>
        `).join('');

        this.manualData = { unmatchedBank, unmatchedExcel };
    }

    selectManualItem(type, index) {
        const item = type === 'bank' ? this.manualData.unmatchedBank[index] : this.manualData.unmatchedExcel[index];
        this.currentManualMatch[type] = item;
        
        const infoId = type === 'bank' ? 'selected-bank-info' : 'selected-excel-info';
        document.getElementById(infoId).innerText = type === 'bank' ? 
            `${item.fecha} | ${formatCurrency(item.cargo || item.abono)}` : 
            `${item.proveedor} | ${formatCurrency(item.total)}`;
        document.getElementById(infoId).classList.add('active');

        // Toggle visual selection
        const listItems = document.querySelectorAll(`#list-unmatched-${type} li`);
        listItems.forEach(li => li.classList.remove('selected'));
        listItems[index].classList.add('selected');

        // Enable confirm if both selected
        document.getElementById('btn-confirm-manual').disabled = !(this.currentManualMatch.bank && this.currentManualMatch.excel);
    }

    confirmManualMatch() {
        const { bank, excel } = this.currentManualMatch;
        
        // Update Reconciliation Results
        // 1. Remove the old separate entries
        this.reconciliationResults = this.reconciliationResults.filter(r => 
            !(r.bank === bank && r.excel === null) && 
            !(r.excel === excel && r.bank === null)
        );

        // 2. Add the new manual match
        this.reconciliationResults.push({
            bank,
            excel,
            status: 'CONCILIADO_MANUAL',
            notes: 'Conciliación forzada por usuario'
        });

        // 3. Log it
        if (!this.auditLogs) this.auditLogs = [];
        this.auditLogs.push({
            timestamp: new Date().toISOString(),
            action: 'CONCILIACION_MANUAL',
            details: `Vinculado: ${bank.descripcion} (${formatCurrency(bank.cargo || bank.abono)}) con ${excel.proveedor} (${formatCurrency(excel.total)})`
        });

        this.saveToLocalStorage();
        this.refreshUI();
        this.closeManualModal();
    }

    filterManualList(type, query) {
        const items = document.querySelectorAll(`#list-unmatched-${type} li`);
        items.forEach(item => {
            const text = item.innerText.toLowerCase();
            item.style.display = text.includes(query.toLowerCase()) ? 'block' : 'none';
        });
    }

    applyExpenseFilter(filterValue) {
        const rows = document.querySelectorAll('#table-expenses tbody tr');
        
        // Recalcular totales solo de filas visibles
        let visibleTotals = { subtotal16: 0, iva16: 0, subtotal0: 0, total: 0 };

        rows.forEach((row, idx) => {
            const exp = this.excelData[idx];
            if (!exp) return;

            let visible = true;
            if (filterValue === 'cash') {
                visible = exp.esEfectivo === true;
            } else if (filterValue === 'electronic') {
                visible = exp.esEfectivo !== true;
            }

            row.style.display = visible ? '' : 'none';

            if (visible) {
                visibleTotals.subtotal16 += exp.subtotal16 || 0;
                visibleTotals.iva16      += exp.iva16      || 0;
                visibleTotals.subtotal0  += exp.subtotal0  || 0;
                visibleTotals.total      += exp.total      || 0;
            }
        });

        // Actualizar tfoot
        const fmt = (v) => `$${v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
        document.getElementById('total-base').innerText    = fmt(visibleTotals.subtotal16);
        document.getElementById('total-iva').innerText     = fmt(visibleTotals.iva16);
        document.getElementById('total-ieps').innerText    = fmt(visibleTotals.subtotal0);
        document.getElementById('total-general').innerText = fmt(visibleTotals.total);

        // Actualizar panel resumen superior
        const sumTotal  = document.getElementById('sum-total-general');
        const sumBase16 = document.getElementById('sum-subtotal16');
        const sumIva16  = document.getElementById('sum-iva16');
        const sumBase0  = document.getElementById('sum-subtotal0');
        const sumCuadre = document.getElementById('sum-cuadre');

        if (sumTotal)  sumTotal.innerText  = fmt(visibleTotals.total);
        if (sumBase16) sumBase16.innerText = fmt(visibleTotals.subtotal16);
        if (sumIva16)  sumIva16.innerText  = fmt(visibleTotals.iva16);
        if (sumBase0)  sumBase0.innerText  = fmt(visibleTotals.subtotal0);

        if (sumCuadre) {
            const calculado = visibleTotals.subtotal16 + visibleTotals.iva16 + visibleTotals.subtotal0;
            const dif = Math.abs(calculado - visibleTotals.total);
            if (dif < 1) {
                sumCuadre.innerText = `✅ ${fmt(calculado)}`;
                sumCuadre.style.color = '#0057FF';
            } else {
                sumCuadre.innerText = `⚠️ ${fmt(calculado)} (dif. ${fmt(dif)})`;
                sumCuadre.style.color = '#FF2D78';
            }
        }
    }

    switchPage(pageId, navItem) {
        // ... (rest of the class)

        // Hide all pages
        document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
        // Show target page
        document.getElementById(pageId).classList.add('active');
        
        // Update sidebar
        document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
        navItem.classList.add('active');

        // Update header title
        const titles = {
            'pg-upload': 'Carga de Documentos',
            'pg-reconciliation': 'Dashboard de Conciliación',
            'pg-expenses': 'Relación de Gastos',
            'pg-accounting': 'Pólizas Contables'
        };
        document.getElementById('page-title').innerText = titles[pageId] || 'Conciliador PRO';
    }

    async process() {
        console.log("Iniciando proceso...");
        
        const overlay = document.getElementById('processing-overlay');
        const loaderText = document.getElementById('loader-text');
        const progressBar = document.getElementById('main-progress');

        if (!overlay) {
            alert("Error Crítico: No se encontró el elemento 'processing-overlay' en el HTML.");
            return;
        }

        if (!this.fileHandler.bankFiles || this.fileHandler.bankFiles.length === 0 || !this.fileHandler.excelFile) {
            alert("Atención: Debes seleccionar los archivos de Banco (imágenes o PDF) y el de Excel antes de iniciar.");
            return;
        }

        overlay.style.display = 'flex';
        progressBar.style.width = '5%';
        
        try {
            // Step 1: Parse Excel
            loaderText.innerText = '1/4: Leyendo archivo Excel...';
            this.excelData = await this.excelParser.parse(this.fileHandler.excelFile);
            progressBar.style.width = '20%';

            // Step 2: Parse Bank Files (Loop)
            let combinedBankText = '';
            const totalFiles = this.fileHandler.bankFiles.length;
            
            for (let i = 0; i < totalFiles; i++) {
                const file = this.fileHandler.bankFiles[i];
                loaderText.innerText = `2/4: Analizando banco (${i+1}/${totalFiles})...`;
                
                let fileText = '';
                if (file.type.includes('pdf')) {
                    fileText = await this.ocrProcessor.processPDF(file, (p) => {
                        const base = 20 + (i * (60 / totalFiles));
                        progressBar.style.width = `${base + (p * (60 / totalFiles / 100))}%`;
                    });
                } else {
                    fileText = await this.ocrProcessor.processImage(file, (p) => {
                        const base = 20 + (i * (60 / totalFiles));
                        progressBar.style.width = `${base + (p * (60 / totalFiles / 100))}%`;
                    });
                }
                combinedBankText += fileText + '\n';
            }

            this.bankData = this.bankParser.parse(combinedBankText);
            
            if (this.bankData.length === 0) {
                overlay.style.display = 'none';
                Swal.fire({
                    icon: 'warning',
                    title: '0 Movimientos Detectados',
                    html: `
                        <div style="text-align:left;font-size:12px;margin-bottom:10px;">
                            No se pudo detectar ninguna transacción bancaria válida. Esto es lo que el sistema logró extraer del PDF (envíame una captura de este texto):
                        </div>
                        <textarea style="width:100%;height:300px;font-size:11px;font-family:monospace;white-space:pre;overflow:scroll;" readonly>${combinedBankText}</textarea>
                    `,
                    width: 800,
                    confirmButtonText: 'Entendido'
                });
                return;
            }

            // Step 3: Reconcile
            loaderText.innerText = '3/4: Ejecutando conciliación...';
            progressBar.style.width = '85%';
            this.reconciliationResults = this.reconciliationEngine.reconcile(this.bankData, this.excelData);
            
            // Step 4: Render
            loaderText.innerText = '4/4: Generando reportes...';
            progressBar.style.width = '95%';
            
            this.refreshUI();
            this.saveToLocalStorage();

            progressBar.style.width = '100%';
            setTimeout(() => {
                overlay.style.display = 'none';
                Swal.fire({
                    icon: 'success',
                    title: '¡Proceso Completado!',
                    html: `
                        <div style="text-align:left;line-height:1.8;font-size:15px">
                            Se consolidaron:<br>
                            <b>📁 ${totalFiles}</b> archivo(s) de banco<br>
                            <b>🏦 ${this.bankData.length}</b> movimientos detectados<br>
                            <b>📊 ${this.excelData.length}</b> registros en Excel
                        </div>
                    `,
                    confirmButtonText: 'Ver Resultados →',
                    confirmButtonColor: '#2563EB',
                    background: '#fff',
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                    customClass: { confirmButton: 'swal-confirm-btn' }
                }).then(() => {
                    this.switchPage('pg-reconciliation', document.querySelector('[data-target="pg-reconciliation"]'));
                });
            }, 500);

        } catch (error) {
            console.error("ERROR CRÍTICO:", error);
            overlay.style.display = 'none';
            const errorMsg = error.message || (typeof error === 'string' ? error : 'Error desconocido');
            Swal.fire({
                icon: 'error',
                title: 'Error de Procesamiento',
                html: `<div style="text-align:left;font-size:13px">${errorMsg}<br><br><i>RECOMENDACIÓN: Sube los archivos uno por uno o verifica que el PDF no esté protegido.</i></div>`,
                confirmButtonColor: '#FF2D78',
                confirmButtonText: 'Entendido'
            });
        }
    }


}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    window.app = new App();
});