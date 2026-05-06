/**
 * OCR Processor module using Tesseract.js v4.
 * Fix: Tesseract v4 requires createWorker() with no args, then loadLanguage/initialize separately.
 * Fix: PDF.js workerSrc must be set at module load time, before any getDocument() call.
 */

// Configurar PDF.js worker al cargar el módulo (Bug #3 fix)
if (typeof pdfjsLib !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js';
}

export class OCRProcessor {
    constructor() {
        this.worker = null;
    }

    async init() {
        if (!this.worker) {
            // Bug #2 fix: Tesseract.js v4 API — createWorker() sin args, luego load + initialize
            this.worker = await Tesseract.createWorker();
            await this.worker.loadLanguage('spa');
            await this.worker.initialize('spa');
        }
    }

    async processImage(imageFile, onProgress) {
        await this.init();

        const result = await this.worker.recognize(imageFile);

        if (onProgress) onProgress(100);
        
        // Aplicar la misma lógica de reconstrucción tabular (BBox) para imágenes directas
        if (result.data.words && result.data.words.length > 0) {
            const rowsMap = {};
            const tolerance = 15; // Tolerancia vertical para OCR (px)

            result.data.words.forEach(w => {
                const x = w.bbox.x0;
                const y = w.bbox.y0;
                const text = w.text.trim();
                if (!text) return;

                let foundY = null;
                for (const existingY in rowsMap) {
                    if (Math.abs(parseFloat(existingY) - y) <= tolerance) {
                        foundY = existingY;
                        break;
                    }
                }

                if (!foundY) {
                    foundY = y;
                    rowsMap[foundY] = [];
                }
                rowsMap[foundY].push({ x: x, xEnd: w.bbox.x1, text: text });
            });

            const sortedY = Object.keys(rowsMap).sort((a, b) => parseFloat(a) - parseFloat(b));
            let ocrStructured = '';
            
            sortedY.forEach(y => {
                const words = rowsMap[y].sort((a, b) => a.x - b.x);
                let rowText = '';
                for (let j = 0; j < words.length; j++) {
                    rowText += words[j].text;
                    if (j < words.length - 1) {
                        const gap = words[j+1].x - words[j].xEnd;
                        if (gap > 20) {
                            rowText += '\t';
                        } else {
                            rowText += ' ';
                        }
                    }
                }
                ocrStructured += rowText + '\n';
            });
            
            console.log(`Extracted OCR text (Image):\n`, ocrStructured.substring(0, 500) + '...');
            return ocrStructured;
        }

        return result.data.text;
    }

    async processPDF(pdfFile, onProgress) {
        await this.init();

        const arrayBuffer = await pdfFile.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

        let fullText = '';

        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            
            // Verificamos si hay texto nativo
            const hasText = textContent.items.some(item => item.str.trim().length > 0);
            console.log(`Page ${i}: hasText=${hasText}, items=${textContent.items.length}`);

            if (hasText) {
                // Agrupación espacial (reconstrucción tabular)
                const rowsMap = {};
                const tolerance = 4; // Tolerancia vertical en puntos

                textContent.items.forEach(item => {
                    const x = item.transform[4];
                    const y = item.transform[5];
                    const text = item.str.trim();
                    if (!text) return; 

                    let foundY = null;
                    for (const existingY in rowsMap) {
                        if (Math.abs(parseFloat(existingY) - y) <= tolerance) {
                            foundY = existingY;
                            break;
                        }
                    }

                    if (!foundY) {
                        foundY = y;
                        rowsMap[foundY] = [];
                    }
                    
                    rowsMap[foundY].push({ x, text });
                });

                // En PDF nativo, usualmente coordenadas Y mayores están más arriba.
                const sortedY = Object.keys(rowsMap).sort((a, b) => parseFloat(b) - parseFloat(a));
                
                let pageStructuredText = '';
                sortedY.forEach(y => {
                    const rowItems = rowsMap[y].sort((a, b) => a.x - b.x);
                    // Separamos por tabulador para identificar fácilmente las columnas en bankParser
                    pageStructuredText += rowItems.map(i => i.text).join('\t') + '\n';
                });
                
                console.log(`Extracted text from page ${i}:\n`, pageStructuredText.substring(0, 500) + '...');
                fullText += pageStructuredText + '\n';
            } else {
                // Página escaneada: renderizar a canvas y aplicar OCR
                const viewport = page.getViewport({ scale: 1.5 });
                const canvas = document.createElement('canvas');
                canvas.height = viewport.height;
                canvas.width = viewport.width;
                const context = canvas.getContext('2d');

                await page.render({ canvasContext: context, viewport }).promise;

                // Para OCR usamos líneas en lugar de texto plano si está disponible
                const result = await this.worker.recognize(canvas);
                
                // Reconstruir columnas basándonos en los bounding boxes de Tesseract
                if (result.data.words && result.data.words.length > 0) {
                    const rowsMap = {};
                    const tolerance = 15; // Tolerancia vertical para OCR (px)

                    result.data.words.forEach(w => {
                        const x = w.bbox.x0;
                        const y = w.bbox.y0;
                        const text = w.text.trim();
                        if (!text) return;

                        let foundY = null;
                        for (const existingY in rowsMap) {
                            if (Math.abs(parseFloat(existingY) - y) <= tolerance) {
                                foundY = existingY;
                                break;
                            }
                        }

                        if (!foundY) {
                            foundY = y;
                            rowsMap[foundY] = [];
                        }
                        rowsMap[foundY].push({ x: x, xEnd: w.bbox.x1, text: text });
                    });

                    const sortedY = Object.keys(rowsMap).sort((a, b) => parseFloat(a) - parseFloat(b));
                    let ocrStructured = '';
                    
                    sortedY.forEach(y => {
                        const words = rowsMap[y].sort((a, b) => a.x - b.x);
                        let rowText = '';
                        for (let j = 0; j < words.length; j++) {
                            rowText += words[j].text;
                            // Si hay una separación grande con la siguiente palabra, insertamos un tabulador
                            if (j < words.length - 1) {
                                const gap = words[j+1].x - words[j].xEnd;
                                if (gap > 20) { // Si hay más de 20px de espacio, es otra columna
                                    rowText += '\t';
                                } else {
                                    rowText += ' ';
                                }
                            }
                        }
                        ocrStructured += rowText + '\n';
                    });
                    
                    console.log(`Extracted OCR text:\n`, ocrStructured.substring(0, 500) + '...');
                    fullText += ocrStructured + '\n';
                } else {
                    fullText += result.data.text + '\n';
                }
            }

            if (onProgress) onProgress((i / pdf.numPages) * 100);
        }

        return fullText;
    }

    async terminate() {
        if (this.worker) {
            await this.worker.terminate();
            this.worker = null;
        }
    }
}
