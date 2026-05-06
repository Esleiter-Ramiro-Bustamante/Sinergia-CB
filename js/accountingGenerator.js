/**
 * Accounting Generator module.
 * Creates accounting entries (pólizas) based on reconciled and categorized expenses.
 */

export class AccountingGenerator {
    constructor() {
        this.config = {
            bankAccount: '1102-0001',
            cashAccount: '1101-0001',
            ivaAccount: '1107-0001-0001',
            iepsAccount: '5201-0022', // IEPS Combustible example
            baseExpenseAccount: '5201-0021', // Generic expense example
            nonDeductibleAccount: '6001-0001' // Gastos No Deducibles
        };
    }

    generate(expenses) {
        const individualPolizas = [];
        const cashExpenses = [];

        expenses.forEach(exp => {
            // Bug #4 fix: usar exp.esEfectivo (calculado desde ESTATUS en excelParser)
            // como fuente principal; formaPago como respaldo
            const isCash = exp.esEfectivo === true ||
                (exp.formaPago && (
                    String(exp.formaPago).includes('01') ||
                    String(exp.formaPago).toLowerCase().includes('efectivo')
                ));
            
            if (isCash) {
                cashExpenses.push(exp);
            } else {
                individualPolizas.push(this.createIndividualEntry(exp));
            }
        });

        const summaryEntry = cashExpenses.length > 0 ? this.createSummaryEntry(cashExpenses) : null;

        return {
            individual: individualPolizas,
            summary: summaryEntry
        };
    }

    createIndividualEntry(exp) {
        const lines = [];

        // Si no es deducible, todo el importe se va a una cuenta de No Deducibles
        if (exp.deducible === false) {
            lines.push({
                cuenta: this.config.nonDeductibleAccount,
                nombre: 'Gastos No Deducibles',
                debe: exp.total,
                haber: 0,
                tipo: ''
            });
        } else {
            // Línea 1: Base al 16% (tipo A) — solo si existe
            if (exp.subtotal16 > 0) {
                lines.push({ cuenta: this.config.baseExpenseAccount, nombre: 'Gasto al 16%', debe: exp.subtotal16, haber: 0, tipo: 'A' });
            }

            // Línea 2: Base al 0% (tipo B) — solo si existe
            if (exp.subtotal0 > 0) {
                lines.push({ cuenta: this.config.baseExpenseAccount, nombre: 'Gasto al 0%', debe: exp.subtotal0, haber: 0, tipo: 'B' });
            }

            // Línea 3: IEPS — sin tipo
            if (exp.ieps > 0) {
                lines.push({ cuenta: this.config.iepsAccount, nombre: 'IEPS Pagado', debe: exp.ieps, haber: 0, tipo: '' });
            }

            // Línea 4: IVA Acreditable — SIN tipo
            if (exp.iva16 > 0) {
                lines.push({ cuenta: this.config.ivaAccount, nombre: 'IVA Acreditable', debe: exp.iva16, haber: 0, tipo: '' });
            }
        }

        // Línea 5: Bancos (Haber) — sin tipo
        lines.push({
            cuenta: this.config.bankAccount,
            nombre: 'Bancos',
            debe: 0,
            haber: exp.total,
            tipo: ''
        });

        return {
            uuid: exp.uuid,
            fecha: exp.fecha,
            proveedor: exp.proveedor,
            total: exp.total,
            lines: lines
        };
    }

    createSummaryEntry(expenses) {
        const lines = [];
        let grandTotal = 0;

        // Group by account to make a clean summary
        const groups = {
            base16: 0,
            base0: 0,
            iva: 0,
            ieps: 0,
            nonDeductible: 0
        };

        expenses.forEach(exp => {
            grandTotal += exp.total;
            if (exp.deducible === false) {
                groups.nonDeductible += exp.total;
            } else {
                groups.base16 += exp.subtotal16;
                groups.base0 += exp.subtotal0;
                groups.iva += exp.iva16;
                groups.ieps += exp.ieps;
            }
        });

        if (groups.base16 > 0) {
            lines.push({ cuenta: this.config.baseExpenseAccount, nombre: 'Gastos al 16% (Efectivo)', debe: groups.base16, haber: 0, tipo: 'A' });
        }
        if (groups.base0 > 0) {
            lines.push({ cuenta: this.config.baseExpenseAccount, nombre: 'Gastos al 0% (Efectivo)',  debe: groups.base0,  haber: 0, tipo: 'B' });
        }
        if (groups.ieps > 0) {
            lines.push({ cuenta: this.config.iepsAccount, nombre: 'IEPS Pagado (Efectivo)', debe: groups.ieps, haber: 0, tipo: '' });
        }
        if (groups.iva > 0) {
            lines.push({ cuenta: this.config.ivaAccount,  nombre: 'IVA Acreditable (Efectivo)', debe: groups.iva, haber: 0, tipo: '' });
        }
        if (groups.nonDeductible > 0) {
            lines.push({ cuenta: this.config.nonDeductibleAccount, nombre: 'Gastos No Deducibles (Efectivo)', debe: groups.nonDeductible, haber: 0, tipo: '' });
        }

        lines.push({
            cuenta: this.config.cashAccount,
            nombre: 'Caja / Fondo Fijo',
            debe: 0,
            haber: grandTotal,
            tipo: ''
        });

        return {
            fecha: expenses[0].fecha,
            proveedor: 'VARIOS PROVEEDORES (EFECTIVO)',
            total: grandTotal,
            lines: lines,
            isSummary: true,
            expenses: expenses   // Bug #5: pasar detalle de CFDIs al renderer
        };
    }
}