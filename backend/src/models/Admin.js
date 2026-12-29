const { DataTypes } = require('sequelize');
const { sequelize } = require('./db');

const Admin = sequelize.define('Admin', {
  id: {
    type: DataTypes.INTEGER.UNSIGNED,
    autoIncrement: true,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING(100),
    allowNull: false,
  },
  email: {
    type: DataTypes.STRING(150),
    allowNull: false,
    unique: true,
    validate: { isEmail: true },
  },
  password: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  role: {
    type: DataTypes.STRING(50),
    defaultValue: 'admin',
  },
  outlet_id: {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: true,
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  otp_code: {
    type: DataTypes.STRING(6),
    allowNull: true,
  },
  otp_expires_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  login_challenge_hash: { type: DataTypes.STRING(64), allowNull: true },
  login_challenge_expires_at: { type: DataTypes.DATE, allowNull: true },
  login_challenge_attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  totp_last_step: { type: DataTypes.INTEGER, allowNull: true },
  totp_secret: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
  totp_enabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
}, {
  tableName: 'admins',
  underscored: true,
  timestamps: true,
});

module.exports = Admin;
