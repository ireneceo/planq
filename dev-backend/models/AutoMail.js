// 자동 결제 메일 표 7개 — docs/PAYMENT_AUTO_MAIL_DESIGN.md. 한 기능이라 한 파일에 둔다(scripts/migrate-auto-mail.js 와 짝).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

const id = () => ({ type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true });
const int = (allowNull = true) => ({ type: DataTypes.INTEGER, allowNull });
const biz = () => ({ type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } });
const date = () => ({ type: DataTypes.DATE, allowNull: true });
const lang = () => ({ type: DataTypes.ENUM('ko', 'en'), allowNull: false });

function define(name, tableName, attrs, indexes = []) {
  const M = class extends Model {};
  Object.defineProperty(M, 'name', { value: name });
  M.init(attrs, { sequelize, modelName: name, tableName, timestamps: true, underscored: true, indexes });
  return M;
}

const AutoMailSetting = define('AutoMailSetting', 'auto_mail_settings', {
  business_id: { ...biz(), primaryKey: true },
  holiday_pause: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  dunning_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  dunning_enabled_at: date(),
  dunning_steps: { type: DataTypes.JSON, allowNull: true },
  dunning_max: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 3 },
  updated_by: int(),
});
const AutoMailDeferral = define('AutoMailDeferral', 'auto_mail_deferrals', {
  id: id(), business_id: biz(),
  kind: { type: DataTypes.ENUM('project_invoice', 'client_subscription', 'trial_expired'), allowNull: false },
  ref_id: int(false),
  original_date: { type: DataTypes.DATEONLY, allowNull: false },
  send_at: { type: DataTypes.DATE, allowNull: false },
  status: { type: DataTypes.ENUM('pending', 'running', 'done', 'canceled', 'expired', 'failed'), allowNull: false, defaultValue: 'pending' },
  note: { type: DataTypes.STRING(200), allowNull: true },
}, [{ unique: true, name: 'uq_auto_mail_deferral', fields: ['kind', 'ref_id', 'original_date'] }]);
const AutoDunningOverride = define('AutoDunningOverride', 'auto_dunning_overrides', {
  id: id(), business_id: biz(),
  scope: { type: DataTypes.ENUM('client', 'invoice'), allowNull: false },
  ref_id: int(false),
  mode: { type: DataTypes.ENUM('on', 'off'), allowNull: false },
  enabled_at: date(),
  updated_by: int(),
}, [{ unique: true, name: 'uq_auto_dunning_override', fields: ['business_id', 'scope', 'ref_id'] }]);
const DunningSend = define('DunningSend', 'dunning_sends', {
  id: id(), business_id: biz(),
  invoice_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'invoices', key: 'id' } },
  unit: { type: DataTypes.STRING(30), allowNull: false },          // 'inv' | 'inst:<회차 id>'
  due_date: { type: DataTypes.DATEONLY, allowNull: false },
  step: int(false),
  source: { type: DataTypes.ENUM('auto', 'manual'), allowNull: false, defaultValue: 'auto' },
  send_at: date(), notice_at: date(), claimed_at: date(), held_at: date(), sent_at: date(),
  status: { type: DataTypes.ENUM('planned', 'sending', 'sent', 'held', 'skipped', 'excluded', 'failed', 'unknown', 'canceled'), allowNull: false, defaultValue: 'planned' },
  reason: { type: DataTypes.STRING(60), allowNull: true },
  actor_user_id: int(),
}, [{ unique: true, name: 'uq_dunning_send', fields: ['invoice_id', 'unit', 'due_date', 'step'] }]);
const DunningHold = define('DunningHold', 'dunning_holds', {
  invoice_id: { type: DataTypes.INTEGER, allowNull: false, primaryKey: true, references: { model: 'invoices', key: 'id' } },
  business_id: biz(),
  bank_until: date(),      // 통장 대조에서 이 청구서 후보가 나왔다 — 통장 내용은 적지 않는다(D119~D121)
  reply_ok_at: date(),     // 사람이 고객 답장을 보고 «계속 보내기» 를 누른 시각
});
const AutoMailTemplate = define('AutoMailTemplate', 'auto_mail_templates', {
  id: id(), business_id: biz(), kind: { type: DataTypes.STRING(40), allowNull: false }, lang: lang(),
  subject: { type: DataTypes.STRING(200), allowNull: false },
  heading: { type: DataTypes.STRING(200), allowNull: false },
  intro: { type: DataTypes.TEXT, allowNull: false },
  outro: { type: DataTypes.TEXT, allowNull: false },
  updated_by: int(),
}, [{ unique: true, name: 'uq_auto_mail_template', fields: ['business_id', 'kind', 'lang'] }]);
const AutoMailTemplateLog = define('AutoMailTemplateLog', 'auto_mail_template_logs', {
  id: id(), business_id: biz(), kind: { type: DataTypes.STRING(40), allowNull: false }, lang: lang(),
  action: { type: DataTypes.ENUM('edit', 'reset'), allowNull: false },
  copy_json: { type: DataTypes.JSON, allowNull: true },
  user_id: int(),
});

module.exports = { AutoMailSetting, AutoMailDeferral, AutoDunningOverride, DunningSend, DunningHold, AutoMailTemplate, AutoMailTemplateLog };
