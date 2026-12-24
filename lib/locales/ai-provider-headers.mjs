const keys = [
  'Custom headers',
  'Invalid headers. Use Name: value per line or a JSON object.'
];

const translations = {
  fr: [
    'En-têtes personnalisés',
    'En-têtes invalides. Utilisez le format Name: value par ligne ou un objet JSON.'
  ],
  ja: [
    'カスタムヘッダー',
    'ヘッダーが無効です。Name: value の形式で 1 行に 1 つ、または JSON オブジェクトで入力してください。'
  ],
  ko: [
    '사용자 지정 헤더',
    '헤더가 올바르지 않습니다. Name: value 형식으로 한 줄에 하나씩 입력하거나 JSON 객체로 입력하세요.'
  ],
  de: [
    'Eigene Header',
    'Ungültige Header. Verwenden Sie pro Zeile das Format Name: value oder ein JSON-Objekt.'
  ],
  es: [
    'Encabezados personalizados',
    'Encabezados no válidos. Usa el formato Name: value por línea o un objeto JSON.'
  ],
  ru: [
    'Пользовательские заголовки',
    'Недопустимые заголовки. Используйте формат Name: value по одному на строку или JSON-объект.'
  ],
  vi: [
    'Header tùy chỉnh',
    'Header không hợp lệ. Dùng định dạng Name: value mỗi dòng một header hoặc một đối tượng JSON.'
  ],
  'pt-BR': [
    'Cabeçalhos personalizados',
    'Cabeçalhos inválidos. Use o formato Name: value por linha ou um objeto JSON.'
  ],
  tr: [
    'Özel HTTP başlıkları',
    'Geçersiz başlıklar. Satır başına Name: value biçimini veya bir JSON nesnesi kullanın.'
  ],
  th: [
    'เฮดเดอร์แบบกำหนดเอง',
    'เฮดเดอร์ไม่ถูกต้อง ใช้รูปแบบ Name: value บรรทัดละหนึ่งรายการ หรือออบเจ็กต์ JSON'
  ]
};

export function customProviderHeadersUiEntries(language) {
  const values = translations[language];
  if (!Array.isArray(values)) return {};
  return Object.fromEntries(keys.map((key, index) => [key, values[index]]));
}
