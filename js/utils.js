/**
 * Utility functions for formatting, date manipulation and fiscal calculations.
 */

export const formatCurrency = (amount) => {
    return new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
    }).format(amount || 0);
};

export const formatDate = (date) => {
    if (!date) return '';
    if (date instanceof Date) {
        return date.toLocaleDateString('es-MX', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    }
    return date;
};

export const parseDate = (dateStr) => {
    if (!dateStr) return null;
    
    // Handle DD/MM/YYYY
    const parts = dateStr.split(/[\/\-]/);
    if (parts.length === 3) {
        // Assume DD/MM/YYYY or YYYY/MM/DD
        if (parts[0].length === 4) {
            return new Date(parts[0], parts[1] - 1, parts[2]);
        } else {
            return new Date(parts[2], parts[1] - 1, parts[0]);
        }
    }
    
    const date = new Date(dateStr);
    return isNaN(date.getTime()) ? null : date;
};

export const areDatesClose = (date1, date2, daysLimit = 2) => {
    const d1 = parseDate(date1);
    const d2 = parseDate(date2);
    
    if (!d1 || !d2) return false;
    
    const diffTime = Math.abs(d1 - d2);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    return diffDays <= daysLimit;
};

export const getMonthName = (monthIndex) => {
    const months = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    return months[monthIndex];
};

export const detectMonthFromData = (data) => {
    if (!data || data.length === 0) return null;
    
    // Try to find the most frequent month in the data
    const months = data.map(item => {
        if (!item.fecha) return null;
        const d = parseDate(item.fecha);
        return d ? d.getMonth() : null;
    }).filter(m => m !== null);
    
    if (months.length === 0) return null;
    
    const counts = {};
    months.forEach(m => counts[m] = (counts[m] || 0) + 1);
    
    let maxCount = -1;
    let mostFrequent = null;

    for (const m in counts) {
        if (counts[m] > maxCount) {
            maxCount = counts[m];
            mostFrequent = m;
        }
    }
    
    return mostFrequent !== null ? parseInt(mostFrequent) : null;
};


export const generateUUID = () => {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
};

export const getLevenshteinDistance = (a, b) => {
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;

    const matrix = [];
    for (let i = 0; i <= b.length; i++) matrix[i] = [i];
    for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

    for (let i = 1; i <= b.length; i++) {
        for (let j = 1; j <= a.length; j++) {
            if (b.charAt(i - 1) === a.charAt(j - 1)) {
                matrix[i][j] = matrix[i - 1][j - 1];
            } else {
                matrix[i][j] = Math.min(
                    matrix[i - 1][j - 1] + 1, 
                    matrix[i][j - 1] + 1,     
                    matrix[i - 1][j] + 1      
                );
            }
        }
    }
    return matrix[b.length][a.length];
};

export const getSimilarityScore = (s1, s2) => {
    if (!s1 || !s2) return 0;
    let a = s1.toLowerCase().trim();
    let b = s2.toLowerCase().trim();
    
    // Remove common stop words for better matching
    const stopWords = ['sa', 'cv', 'de', 'sapi', 'sc', 'rl'];
    const cleanStr = (s) => s.split(' ').filter(w => !stopWords.includes(w)).join(' ');
    
    a = cleanStr(a);
    b = cleanStr(b);

    if (a === b) return 1.0;
    if (a.includes(b) || b.includes(a)) return 0.85;

    const distance = getLevenshteinDistance(a, b);
    const maxLength = Math.max(a.length, b.length);
    if (maxLength === 0) return 0;
    
    return (maxLength - distance) / maxLength;
};
