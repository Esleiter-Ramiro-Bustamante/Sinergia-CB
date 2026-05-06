/**
 * Bank Statement Parser module.
 * Extracts transactions from bank PDF text or OCR results.
 */

export class BankParser {
    constructor() {
        this.transactions = [];
        // Perfiles bancarios (índices de columna en la tabla extraída)
        this.profiles = {
            BBVA: { dateCol: 0, descCol: 2, cargoCol: 3, abonoCol: 4, keywords: ['bbva', 'bancomer', 'pago de cuenta'] },
            SANTANDER: { dateCol: 0, descCol: 1, cargoCol: 2, abonoCol: 3, keywords: ['santander', 'supernet'] },
            BANORTE: { dateCol: 0, descCol: 1, cargoCol: 2, abonoCol: 3, keywords: ['banorte', 'enlace'] },
            GENERIC: { dateCol: 0, descCol: 1, cargoCol: 2, abonoCol: 3, keywords: [] }
        };
    }

    detectProfile(text) {
        const lowerText = text.toLowerCase().substring(0, 2000); // Buscar en el encabezado
        for (const [name, profile] of Object.entries(this.profiles)) {
            if (name === 'GENERIC') continue;
            if (profile.keywords.some(kw => lowerText.includes(kw))) {
                console.log(`Perfil bancario detectado: ${name}`);
                return profile;
            }
        }
        console.log(`Perfil bancario detectado: GENERIC`);
        return this.profiles.GENERIC;
    }

    parseAmount(str) {
        if (!str) return 0;
        // Limpiar símbolos de moneda y comas
        const cleaned = str.replace(/[$]/g, '').replace(/,/g, '').trim();
        const val = parseFloat(cleaned);
        return isNaN(val) ? 0 : Math.abs(val);
    }

    parse(text) {
        console.log("=== INICIO PARSEO BANCO ===");
        console.log(text.substring(0, 1000) + "...\n(Total length: " + text.length + ")");
        
        const lines = text.split('\n');
        const transactions = [];
        const profile = this.detectProfile(text);
        
        // Regex más permisiva para validar si una celda parece fecha (DD/MM, DD-MM-YYYY, DD MAR, DD/MAR)
        const dateRegex = /^(\d{1,2}[\/\-]\d{1,2}([\/\-]\d{2,4})?|[A-Z]{3}\s+\d{1,2}|\d{1,2}[\s\/\-]+[A-Z]{3})/i;

        lines.forEach((line, index) => {
            const cols = line.split('\t').map(c => c.trim());
            // Si la línea no tiene suficientes columnas o no empieza con una fecha, la ignoramos
            if (cols.length < 3) return;
            
            const possibleDate = cols[profile.dateCol] || cols[0];
            if (!dateRegex.test(possibleDate)) {
                // Si no empieza con fecha, podría ser continuación de la descripción anterior
                if (transactions.length > 0) {
                    const extraDesc = cols.join(' ').trim();
                    // Evitar concatenar totales o saldos sueltos a la descripción
                    if (extraDesc && !extraDesc.toLowerCase().includes('saldo') && !extraDesc.match(/^[\d.,$-]+$/)) {
                        transactions[transactions.length - 1].descripcion += ' ' + extraDesc;
                    }
                }
                return;
            }

            let descripcion = cols[profile.descCol] || cols[1] || '';
            // Ignorar encabezados o líneas de saldo que se cuelan
            if (descripcion.toLowerCase().includes('saldo') || descripcion.toLowerCase().includes('total')) return;

            let cargo = this.parseAmount(cols[profile.cargoCol]);
            let abono = this.parseAmount(cols[profile.abonoCol]);

            // Si ambos son 0, tal vez el formato varíe. Usamos heurística de fallback
            if (cargo === 0 && abono === 0 && cols.length > 2) {
                // Buscar la primera columna numérica al final
                for (let i = cols.length - 1; i >= 1; i--) {
                    const val = this.parseAmount(cols[i]);
                    if (val > 0) {
                        // Si es negativo en el string original (ej. -100.00), es cargo
                        if (cols[i].includes('-')) cargo = val;
                        else abono = val; // Asumimos abono si no hay signo, o cargo si lo deduce el perfil
                        break;
                    }
                }
            }

            // Si encontramos un movimiento real
            if (cargo > 0 || abono > 0) {
                transactions.push({
                    fecha: possibleDate.match(dateRegex)[0],
                    descripcion: descripcion,
                    cargo: cargo,
                    abono: abono,
                    total: cargo || abono,
                    raw: line
                });
            }
        });

        console.log(`Parsed ${transactions.length} transactions from bank.`);
        this.transactions = transactions;
        return transactions;
    }


    /**
     * Helper to process the specific "Auxiliar Bancario" format seen in images.
     */
    parseAuxiliarFormat(rows) {
        // rows is an array of objects/arrays from OCR or PDF parsing
        return rows.map(row => ({
            fecha: row.fecha,
            descripcion: row.descripcion,
            cargo: parseFloat(row.retiro || 0),
            abono: parseFloat(row.deposito || 0),
            total: parseFloat(row.retiro || 0) || parseFloat(row.deposito || 0)
        }));
    }
}
