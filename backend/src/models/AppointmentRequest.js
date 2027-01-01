const { DataTypes } = require('sequelize');
const { sequelize } = require('./db');

// Keep the receipt even after deletion so an old retry cannot recreate a removed appointment.
module.exports = sequelize.define('AppointmentRequest', {
  request_key: { type: DataTypes.STRING(80), primaryKey: true },
  fingerprint: { type: DataTypes.STRING(64), allowNull: false },
  appointment_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
}, { tableName: 'appointment_requests', timestamps: false });
