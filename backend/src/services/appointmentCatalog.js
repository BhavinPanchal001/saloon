const { Op } = require('sequelize');
const { OutletServicePrice, Service, Staff, Outlet } = require('../models');
const { check } = require('../utils/appointmentValues');

function offeredAt(item, outlet) {
  const ids = item.assigned_outlet_ids || [];
  return !ids.length || ids.map(Number).includes(Number(outlet));
}

async function resolveSelection(outletId, serviceId, staffId, transaction) {
  const outlet = await Outlet.findByPk(outletId, { transaction });
  check(outlet?.status === 'active', 'Select an active outlet.');
  const service = serviceId && await Service.findByPk(serviceId, { transaction });
  if (serviceId) {
    check(service?.status === 'active' && offeredAt(service, outletId), 'Service unavailable at this outlet.');
  }
  if (staffId) {
    const staff = await Staff.findByPk(staffId, { transaction });
    check(staff?.status === 'active' && (!staff.assigned_outlet_id || staff.assigned_outlet_id === outletId),
      'Choose an active employee at this outlet.');
  }
  return service;
}

async function pricesFor(outlets, services) {
  if (!outlets.length || !services.length) return new Map();
  const rows = await OutletServicePrice.findAll({
    where: { outlet_id: { [Op.in]: outlets }, service_id: { [Op.in]: services } },
  });
  return new Map(rows.map(row => [row.outlet_id + '/' + row.service_id, Number(row.price)]));
}

// Each appointment can have its own outlet price, even for the same service.
async function applyOutletPrices(appointments) {
  const linked = appointments.filter(a => a.service);
  const prices = await pricesFor([...new Set(linked.map(a => a.outlet_id))],
    [...new Set(linked.map(a => a.service_id))]);
  for (const apt of linked) {
    const price = prices.get(apt.outlet_id + '/' + apt.service_id);
    if (price !== undefined) apt.service.setDataValue('price', price);
  }
  return appointments;
}

module.exports = { offeredAt, resolveSelection, pricesFor, applyOutletPrices };
