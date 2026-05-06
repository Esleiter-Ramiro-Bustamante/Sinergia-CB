/**
 * Excel Parser module using SheetJS (XLSX).
 * Extracts expense data from uploaded spreadsheets.
 */

export class ExcelParser {
    constructor() {
        this.data = [];
    }

    async parse(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            
            reader.onload = (e) => {
                try {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: 'array' });
                    const firstSheetName = workbook.SheetNames[0];
                    const worksheet = workbook.Sheets[firstSheetName];
                    
                    // Convert to JSON — defval:'' evita desplazamiento de columnas por celdas vacías
                    const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
                    
                    // Process headers and rows
                    const processed = this.processData(jsonData);
                    this.data = processed;
                    resolve(processed);
                } catch (error) {
                    reject(error);
                }
            };
            
            reader.onerror = (error) => reject(error);
            reader.readAsArrayBuffer(file);
        });
    }

    processData(rows) {
        if (rows.length < 1) return [];

        // Detectar fila de encabezado — se amplían palabras clave para cubrir el Excel real
        // El Excel real tiene: RAZON SOCIAL, SUBTOTAL 16%, IVA 16%, SUB 0%, TOTAL, ESTATUS
        let headerIndex = -1;
        for (let i = 0; i < Math.min(rows.length, 20); i++) {
            const rowStr = rows[i].join('|').toLowerCase()
                .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
            if (
                rowStr.includes('total') ||
                rowStr.includes('uuid') ||
                rowStr.includes('fiscal') ||
                rowStr.includes('razon') ||
                rowStr.includes('subtotal') ||
                rowStr.includes('estatus') ||
                rowStr.includes('iva')
            ) {
                headerIndex = i;
                break;
            }
        }

        if (headerIndex === -1) headerIndex = 0; // Fallback to first row

        const headers = rows[headerIndex].map(h => {
            return String(h || '')
                .trim()
                .toLowerCase()
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, ""); // Remove accents
        });
        const dataRows = rows.slice(headerIndex + 1);
        const uuidTracker = new Set();
        const duplicates = new Set();

        const processed = dataRows.map(row => {
            const item = {};
            headers.forEach((header, index) => {
                item[header] = row[index];
            });

            const uuid = (item['folio fiscal'] || item['uuid'] || item['folio'] || '').trim().toUpperCase();
            
            // Track duplicates
            let isDuplicate = false;
            if (uuid && uuid !== '') {
                if (uuidTracker.has(uuid)) {
                    isDuplicate = true;
                    duplicates.add(uuid);
                } else {
                    uuidTracker.add(uuid);
                }
            }

            // Bug #2 fix: SheetJS puede devolver fechas como número serial de Excel
            // La fórmula estándar: serial 1 = 1 Ene 1900, con corrección del bug de 1900
            const rawFecha = item['fecha'] || item['fecha de emision'] || item['emision'] || '';
            let fechaStr = '';
            if (typeof rawFecha === 'number' && rawFecha > 1000) {
                // Número serial de Excel → Date
                const excelEpoch = new Date(1899, 11, 30); // 30-Dec-1899
                const d = new Date(excelEpoch.getTime() + rawFecha * 86400000);
                fechaStr = `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
            } else if (typeof rawFecha === 'string' && rawFecha.length >= 8) {
                // "2026-03-18 21:45:17" → tomar solo la fecha
                fechaStr = rawFecha.substring(0, 10).replace(/-/g, '/').split('/').reverse().join('/');
            } else {
                fechaStr = String(rawFecha);
            }

            // Heuristic to find values in different possible column names
            // FIX: Columna real en el Excel es "SUB 0%" — se agrega al mapeo
            const val16 = parseFloat(item['subtotal 16%'] || item['subtotal 16'] || item['base 16%'] || 0);
            const val0 = parseFloat(item['sub 0%'] || item['subtotal 0%'] || item['subtotal 0'] || item['base 0%'] || item['sub 0'] || 0);
            const valIva = parseFloat(item['iva 16%'] || item['iva 16'] || item['iva'] || 0);
            const valTotal = parseFloat(item['total'] || item['monto'] || item['importe'] || 0);

            // Leer columna ESTATUS del Excel (ej: "DED 16%", "EFE 16%", "DED 0%", "DED 16 Y 0%", "EFE 0%")
            const estatusRaw = String(item['estatus'] || item['status'] || item['estatus cfdi'] || '').trim().toUpperCase();

            // Derivar si es efectivo desde el estatus o desde forma de pago
            const formaPagoRaw = String(item['forma de pago'] || '').toLowerCase();
            const esEfectivo = estatusRaw.includes('EFE') || formaPagoRaw.includes('efectivo') || formaPagoRaw.includes('01');

            // Tipo A = tiene IVA 16%, Tipo B = solo 0% (sin IVA acreditable)
            const tipo = val16 > 0 ? 'A' : 'B';

            // Map columns to standard internal format
            return {
                uuid: uuid,
                fecha: fechaStr,
                proveedor: item['razon social'] || item['proveedor'] || item['receptor'] || item['nombre'] || item['emisor'] || item['contribuyente'] || item['descripcion'] || item['cliente'] || item['beneficiario'] || 'Desconocido',
                subtotal16: val16,
                iva16: valIva,
                subtotal0: val0,
                ieps: parseFloat(item['ieps'] || 0),
                total: valTotal || (val16 + valIva + val0),
                metodoPago: item['metodo de pago'] || item['método de pago'] || 'PUE',
                formaPago: item['forma de pago'] || '03 - Transferencia',
                usoCfdi: item['uso de cfdi'] || item['uso cfdi'] || 'G03',
                estatus: estatusRaw,
                esEfectivo: esEfectivo,
                comentarios: item['comentarios'] || '',
                tipo: tipo,
                isDuplicate: isDuplicate
            };

        }).filter(item => {
            // Excluir filas completamente vacías o sin total
            if (!item.total || item.total <= 0) return false;
            return true;
        });

        // ── Detección de fila de TOTALES del Excel ──────────────────────
        // La fila de totales puede tener UUID o no. La señal definitiva es que
        // sus valores numéricos (sub16, iva, sub0, total) coincidan exactamente
        // con la suma de TODOS los demás registros del array.
        //
        // Algoritmo: para cada registro, calcular la suma de los DEMÁS y ver si
        // este registro ≈ esa suma. Si coincide → es la fila de totales, excluir.
        // ────────────────────────────────────────────────────────────────

        const filtered = processed.filter((item, idx) => {
            // Solo aplica si hay más de 1 registro
            if (processed.length <= 1) return true;

            // Suma de todos los demás registros (excluyendo el actual)
            const otherTotal    = processed.filter((_, i) => i !== idx).reduce((s, r) => s + (r.total      || 0), 0);
            const otherBase16   = processed.filter((_, i) => i !== idx).reduce((s, r) => s + (r.subtotal16 || 0), 0);
            const otherIva      = processed.filter((_, i) => i !== idx).reduce((s, r) => s + (r.iva16      || 0), 0);

            // Tolerancia de $2 para redondeos
            const TOL = 2;
            const esTotalPorMonto   = otherTotal  > 0 && Math.abs(item.total      - otherTotal)  < TOL;
            const esTotalPorBase16  = otherBase16 > 0 && Math.abs(item.subtotal16 - otherBase16) < TOL;
            const esTotalPorIva     = otherIva    > 0 && Math.abs(item.iva16      - otherIva)    < TOL;

            // Si al menos 2 de las 3 columnas coinciden con la suma de los demás → es fila de totales
            const coincidencias = [esTotalPorMonto, esTotalPorBase16, esTotalPorIva].filter(Boolean).length;
            if (coincidencias >= 2) {
                console.warn(`[ExcelParser] Fila de TOTALES detectada y excluida: "${item.proveedor}" total=${item.total}`);
                return false;
            }

            return true;
        });


        // Mark the first occurrence as well if there were duplicates
        if (duplicates.size > 0) {
            filtered.forEach(item => {
                if (duplicates.has(item.uuid)) {
                    item.hasDuplicate = true;
                }
            });
        }

        return filtered;
    }
}

