import { areDatesClose, getSimilarityScore } from './utils.js';

export class ReconciliationEngine {
    constructor(dateMargin = 2) {
        this.dateMargin = dateMargin;
        this.results = [];
    }

    /**
     * Reconcile bank transactions against excel expenses.
     */
    reconcile(bankTransactions, excelExpenses) {
        const matches = [];
        const unmatchedExcel = [...excelExpenses];

        bankTransactions.forEach(bt => {
            const isDeposit = bt.abono > 0;
            const btAmount = isDeposit ? parseFloat(bt.abono.toFixed(2)) : parseFloat(bt.cargo.toFixed(2));
            
            // 0. Detect Bank Fees (Comisiones e IVA)
            const descLower = bt.descripcion.toLowerCase();
            if (!isDeposit && (descLower.includes('comision') || descLower.includes('cuota') || descLower.includes('iva '))) {
                matches.push({
                    bank: bt,
                    excel: { proveedor: 'COMISIÓN/IVA BANCARIO', total: btAmount },
                    status: 'COMISION_BANCARIA',
                    notes: 'Identificado como comisión bancaria automática'
                });
                return;
            }

            // 1. Exact match with Fuzzy Name Scoring
            let bestExactMatch = null;
            let highestScore = 0;
            
            for (const ee of unmatchedExcel) {
                if (Math.abs(parseFloat(ee.total.toFixed(2)) - btAmount) < 0.01) {
                    let score = areDatesClose(bt.fecha, ee.fecha, this.dateMargin) ? 0.5 : 0;
                    // Add fuzzy matching score
                    score += getSimilarityScore(bt.descripcion, ee.proveedor) * 0.5;
                    
                    if (score > highestScore) {
                        highestScore = score;
                        bestExactMatch = ee;
                    }
                }
            }

            // If we have an exact amount match and either dates are close or names match decently
            if (bestExactMatch && highestScore >= 0.2) {
                matches.push({
                    bank: bt,
                    excel: bestExactMatch,
                    status: 'CONCILIADO',
                    score: Math.round(highestScore * 100)
                });
                unmatchedExcel.splice(unmatchedExcel.indexOf(bestExactMatch), 1);
                return;
            }

            // 2. Partial Matching (N-to-1 grouping)
            let currentSum = 0;
            const potentialPartialMatches = [];
            
            // Sort by date to prioritize closer items
            const candidates = unmatchedExcel
                .sort((a, b) => Math.abs(new Date(a.fecha) - new Date(bt.fecha)) - Math.abs(new Date(b.fecha) - new Date(bt.fecha)));

            for (const candidate of candidates) {
                // A simple greedy approach to find subset sum
                if (currentSum + candidate.total <= btAmount + 0.01) {
                    currentSum += candidate.total;
                    potentialPartialMatches.push(candidate);
                    if (Math.abs(currentSum - btAmount) < 0.01) break;
                }
            }

            if (Math.abs(currentSum - btAmount) < 0.01 && potentialPartialMatches.length > 1) {
                matches.push({
                    bank: bt,
                    excel: { proveedor: `MULTIPLE (${potentialPartialMatches.length} registros)`, total: currentSum },
                    partialMatches: potentialPartialMatches,
                    status: 'CONCILIADO_MULTIPLE',
                    notes: `Movimiento cubre ${potentialPartialMatches.length} registros.`
                });
                
                potentialPartialMatches.forEach(pm => {
                    unmatchedExcel.splice(unmatchedExcel.indexOf(pm), 1);
                });
                return;
            }

            // 3. No match found
            matches.push({
                bank: bt,
                excel: null,
                status: isDeposit ? 'INGRESO_SIN_REGISTRO' : 'GASTO_SIN_REGISTRO',
                notes: isDeposit ? 'Depósito no identificado en Excel' : 'Cargo no identificado en Excel'
            });
        });

        // Add remaining unmatched Excel items
        unmatchedExcel.forEach(ee => {
            matches.push({
                bank: null,
                excel: ee,
                status: 'PENDIENTE_EN_BANCO',
                notes: 'Registro en Excel sin movimiento bancario'
            });
        });

        this.results = matches;
        return matches;
    }


    getStats() {
        const bankWithExcel = this.results.filter(r => r.bank && r.excel).length;
        const totalExcel = this.results.filter(r => r.excel).length;
        const totalBank = this.results.filter(r => r.bank).length;

        return {
            totalBank: totalBank,
            totalExcel: totalExcel,
            reconciled: bankWithExcel,
            discrepancies: this.results.filter(r => r.status !== 'CONCILIADO' && r.bank).length,
            pendingBank: this.results.filter(r => r.status === 'PENDIENTE_EN_BANCO').length
        };
    }
}