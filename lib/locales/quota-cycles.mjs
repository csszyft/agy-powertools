const keys = [
  'Plan quota history', 'Weekly quota', '5-hour quota', 'Estimated cost',
  'Estimated tokens', 'Model pool', 'Plan tier changed', 'Pricing changed',
  'Usage sources changed', 'Some usage was not recorded', 'For reference only', 'Promotional pricing',
  'Recorded usage', 'Previous comparable cycle', 'Some models lack pricing. Cost estimates are unavailable.', 'No cycles recorded yet',
  'Last cycle'
];

const translations = {
  fr: [
    'Historique du quota du forfait', 'Quota hebdomadaire', 'Quota sur 5 h', 'Coût estimé',
    'Tokens estimés', 'Groupe de modèles', 'Niveau du forfait modifié', 'Tarification modifiée',
    'Sources de consommation modifiées', 'Consommation partiellement enregistrée', 'À titre indicatif', 'Tarif promotionnel',
    'Consommation enregistrée', 'Cycle comparable précédent', 'Les tarifs de certains modèles manquent. Impossible d’estimer le coût.', 'Aucun cycle enregistré',
    'Cycle précédent'
  ],
  ja: [
    'プランの利用枠の推移', '週間利用枠', '5 時間の利用枠', '推定金額',
    '推定トークン数', 'モデルグループ', 'プランのランクが変わりました', '料金体系が変わりました',
    '使用量の集計元が変わりました', '一部の使用量が未記録です', '参考値', 'キャンペーン料金',
    '記録済みの使用量', '比較可能な前周期', '一部のモデルに料金情報がないため、金額を推定できません。', '周期の記録はまだありません',
    '前回の周期'
  ],
  ko: [
    '요금제 할당량 추이', '주간 할당량', '5시간 할당량', '예상 비용',
    '예상 토큰 수', '모델 그룹', '요금제 등급 변경', '요금 기준 변경',
    '사용량 집계 출처 변경', '일부 사용량이 기록되지 않음', '참고용', '프로모션 요금',
    '기록된 사용량', '비교 가능한 이전 주기', '일부 모델의 가격 정보가 없어 비용을 추정할 수 없습니다.', '아직 기록된 주기가 없습니다',
    '지난 주기'
  ],
  de: [
    'Kontingentverlauf des Tarifs', 'Wochenkontingent', '5-Stunden-Kontingent', 'Geschätzte Kosten',
    'Geschätzte Tokenzahl', 'Modellgruppe', 'Tarifstufe geändert', 'Preismodell geändert',
    'Nutzungsquellen geändert', 'Nutzung nur teilweise erfasst', 'Nur Richtwert', 'Aktionspreis',
    'Erfasste Nutzung', 'Vorheriger vergleichbarer Zyklus', 'Für einige Modelle fehlen Preise. Eine Kostenschätzung ist nicht möglich.', 'Noch keine Zyklen erfasst',
    'Letzter Zyklus'
  ],
  es: [
    'Historial de la cuota del plan', 'Cuota semanal', 'Cuota de 5 horas', 'Coste estimado',
    'Tokens estimados', 'Grupo de modelos', 'Cambió el nivel del plan', 'Cambiaron las tarifas',
    'Cambiaron las fuentes de uso', 'No se registró todo el consumo', 'Solo como referencia', 'Tarifa promocional',
    'Consumo registrado', 'Ciclo comparable anterior', 'Faltan precios de algunos modelos. No se puede estimar el coste.', 'Aún no hay ciclos registrados',
    'Ciclo anterior'
  ],
  ru: [
    'История квоты тарифа', 'Квота на неделю', 'Квота на 5 часов', 'Оценка стоимости',
    'Оценка числа токенов', 'Группа моделей', 'Изменился уровень тарифа', 'Изменились расценки',
    'Изменились источники данных о расходе', 'Часть расхода не учтена', 'Только для справки', 'Акционная цена',
    'Учтённый расход', 'Предыдущий сопоставимый цикл', 'Для некоторых моделей нет цен. Оценить стоимость пока нельзя.', 'Циклы пока не записаны',
    'Прошлый цикл'
  ],
  vi: [
    'Lịch sử hạn mức của gói', 'Hạn mức tuần', 'Hạn mức 5 giờ', 'Chi phí ước tính',
    'Số token ước tính', 'Nhóm mô hình', 'Đã đổi hạng gói', 'Đã đổi cách tính giá',
    'Đã đổi nguồn dữ liệu sử dụng', 'Một phần mức sử dụng chưa được ghi lại', 'Chỉ để tham khảo', 'Giá khuyến mãi',
    'Mức sử dụng đã ghi nhận', 'Chu kỳ trước có thể so sánh', 'Một số mô hình thiếu thông tin giá. Chưa thể ước tính chi phí.', 'Chưa ghi nhận chu kỳ nào',
    'Chu kỳ trước'
  ],
  'pt-BR': [
    'Histórico da cota do plano', 'Cota semanal', 'Cota de 5 horas', 'Custo estimado',
    'Tokens estimados', 'Grupo de modelos', 'Nível do plano alterado', 'Preços alterados',
    'Fontes de uso alteradas', 'Parte do consumo não foi registrada', 'Apenas para referência', 'Preço promocional',
    'Consumo registrado', 'Ciclo comparável anterior', 'Faltam preços de alguns modelos. Não é possível estimar o custo.', 'Nenhum ciclo registrado ainda',
    'Ciclo anterior'
  ],
  tr: [
    'Plan kotası geçmişi', 'Haftalık kota', '5 saatlik kota', 'Tahmini maliyet',
    'Tahmini token sayısı', 'Model havuzu', 'Plan düzeyi değişti', 'Fiyatlandırma değişti',
    'Kullanım kaynakları değişti', 'Kullanımın bir kısmı kaydedilmedi', 'Yalnızca bilgi amaçlı', 'Kampanyalı fiyat',
    'Kaydedilen kullanım', 'Önceki karşılaştırılabilir dönem', 'Bazı modellerin fiyatı eksik. Maliyet tahmin edilemiyor.', 'Henüz dönem kaydedilmedi',
    'Önceki dönem'
  ],
  th: [
    'ประวัติโควตาของแพ็กเกจ', 'โควตารายสัปดาห์', 'โควตา 5 ชั่วโมง', 'ค่าใช้จ่ายโดยประมาณ',
    'จำนวนโทเคนโดยประมาณ', 'กลุ่มโมเดล', 'ระดับแพ็กเกจเปลี่ยนไป', 'ราคาเปลี่ยนไป',
    'แหล่งข้อมูลการใช้งานเปลี่ยนไป', 'ไม่ได้บันทึกการใช้งานบางส่วน', 'ใช้เพื่ออ้างอิงเท่านั้น', 'ราคาโปรโมชัน',
    'การใช้งานที่บันทึกไว้', 'รอบก่อนที่เปรียบเทียบได้', 'บางโมเดลไม่มีข้อมูลราคา จึงยังประมาณค่าใช้จ่ายไม่ได้', 'ยังไม่มีรอบที่บันทึกไว้',
    'รอบที่แล้ว'
  ]
};

export function quotaCycleUiEntries(language) {
  const values = translations[language];
  return values ? Object.fromEntries(keys.map((key, index) => [key, values[index]])) : {};
}
