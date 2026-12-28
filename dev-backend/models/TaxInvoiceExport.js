// TaxInvoiceExport — 홈택스 일괄발급 엑셀에 담은 세금계산서 한 단위 = 한 줄 (docs/HOMETAX_ACCOUNTING_EXPORT_DESIGN.md §4.4)
//   ★ open_key UNIQUE 가 «같은 건을 두 파일에 담는 것» 을 막는 유일한 장치다(홈택스는 중복 발행을 막아 주지 않는다).
//     풀면(released) NULL — 그때만 다시 담을 수 있다.
//   ★ cells 는 만든 순간의 59칸 사본 — 다시 받기는 이 값 그대로(새로 계산하지 않는다).
//   ★ 청구서와 외래 키로 묶지 않는다 — 청구서를 지워도 «그 줄은 올리지 마세요» 를 알려야 한다. 상태는 저장하지 않고 파생(services/hometaxBulk).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class TaxInvoiceExport extends Model {}

TaxInvoiceExport.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  batch_key: { type: DataTypes.STRING(24), allowNull: false },        // 같이 받은 묶음 — 'YYYYMMDD-xxxxxx'
  invoice_id: { type: DataTypes.INTEGER, allowNull: false },
  installment_id: { type: DataTypes.INTEGER, allowNull: true },       // 회차 단위면 그 회차, 단건·«한 번에» 는 NULL
  open_key: { type: DataTypes.STRING(40), allowNull: true },          // '<invoice>:<installment|0>' · 풀면 NULL
  written_date: { type: DataTypes.DATEONLY, allowNull: false },       // 작성일자
  supply: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  vat: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  receipt_code: { type: DataTypes.STRING(2), allowNull: false },      // '01' 영수 · '02' 청구
  cells: { type: DataTypes.JSON, allowNull: false },
  released_at: { type: DataTypes.DATE, allowNull: true },
  released_by: { type: DataTypes.INTEGER, allowNull: true },
  created_by: { type: DataTypes.INTEGER, allowNull: false },
}, {
  sequelize,
  tableName: 'tax_invoice_exports',
  timestamps: true, underscored: true,
  indexes: [
    { fields: ['open_key'], unique: true, name: 'uq_tie_open_key' },
    { fields: ['business_id', 'batch_key'], name: 'idx_tie_biz_batch' },
  ],
});

module.exports = TaxInvoiceExport;
