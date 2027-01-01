const { sequelize, Appointment, Customer, Outlet, Staff, Service, Package, OutletPackagePrice } = require('../models');
const { Op } = require('sequelize');

const { check, clock, statuses, optionalId, contact, interval, chronological } = require('../utils/appointmentValues');
const { offeredAt, resolveSelection, pricesFor, applyOutletPrices } = require('../services/appointmentCatalog');
const updateLock = require('../utils/updateLock');
const createOnce = require('../services/appointmentRequests');

// GET /api/appointments
const getAppointments = async (req, res) => {
  try {
    const { outletId, date, staffId, status, search, appointmentId } = req.query;
    const where = { ...req.appointmentScope };

    if (outletId && !where.outlet_id) where.outlet_id = outletId;
    if (appointmentId) {
      where.id = appointmentId;
    } else if (date) {
      where.appointment_date = date;
    }
    if (staffId) where.staff_id = staffId;
    if (status) where.status = status;
    if (search) {
      where[Op.or] = [
        { customer_name: { [Op.like]: `%${search}%` } },
        { customer_phone: { [Op.like]: `%${search}%` } },
      ];
    }

    const appointments = await Appointment.findAll({
      where,
      include: [
        { model: Customer, as: 'customer', attributes: ['id', 'name', 'phone', 'email'] },
        { model: Outlet, as: 'outlet', attributes: ['id', 'name', 'code'] },
        { model: Staff, as: 'staff', attributes: ['id', 'first_name', 'last_name'] },
        { model: Service, as: 'service', attributes: ['id', 'service_name', 'price', 'duration'] },
      ],
      order: [['appointment_date', 'ASC'], ['start_time', 'ASC']],
    });

    await applyOutletPrices(appointments);
    return res.json(appointments.sort(chronological));
  } catch (err) {
    console.error('Error fetching appointments:', err);
    return res.status(500).json({ message: 'Server error fetching appointments.' });
  }
};

// GET /api/appointments/:id
const getAppointmentById = async (req, res) => {
  try {
    const appointment = await Appointment.findOne({
      where: { id: req.params.id, ...req.appointmentScope },
      include: [
        { model: Customer, as: 'customer' },
        { model: Outlet, as: 'outlet' },
        { model: Staff, as: 'staff' },
        { model: Service, as: 'service' },
      ],
    });

    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found.' });
    }

    await applyOutletPrices([appointment]);
    return res.json(appointment);
  } catch (err) {
    console.error('Error fetching appointment:', err);
    return res.status(500).json({ message: 'Server error fetching appointment.' });
  }
};

function handleError(res, err) {
  if (err.appointmentStatus) return res.status(err.appointmentStatus).json({ message: err.message });
  console.error('Appointment save failed:', err);
  return res.status(500).json({ message: 'Unable to save the appointment. Please retry.' });
}

async function resolveClient(body, details, online, transaction) {
  const phone = details.customer_phone;
  const email = online && body.email ? body.email.trim() : null;
  if (!online && optionalId(body.customerId)) {
    const client = await Customer.findByPk(body.customerId, { transaction });
    check(client, 'Select a valid customer.');
    return client.id;
  }
  // Use the submitted contact for guest bookings. A previous session's ID may describe someone else.
  const digits = phone.replace(/\D/g, '');
  const where = online ? { [Op.or]: [
    { phone }, { phone: digits }, { phone: '+' + digits }, { phone: { [Op.like]: '%' + digits.slice(-10) } },
  ] } : { phone };
  let customer = await Customer.findOne({ where, transaction });
  if (!customer) {
    customer = await Customer.create({ name: details.customer_name, phone, email }, { transaction });
  } else if (email && !customer.email) {
    await customer.update({ email }, { transaction });
  }
  return customer.id;
}

async function saveNew(body, online, transaction) {
  const details = contact(body.customerName || (online && body.name),
    body.customerPhone || (online && body.phone), online && body.email);
  let outletId = optionalId(body.outletId);
  if (online && !outletId) {
    const outlet = await Outlet.findOne({ where: { status: 'active' }, order: [['id', 'ASC']], transaction });
    outletId = outlet?.id;
  }
  check(outletId, 'Select an active outlet.');
  const staffId = online ? null : optionalId(body.staffId);
  let serviceId = optionalId(body.serviceId);
  check(body.notes == null || typeof body.notes === 'string', 'Enter valid appointment notes.');
  let notes = body.notes?.trim() || '';
  const packageId = online && optionalId(body.packageId);
  if (packageId) {
    check(!serviceId, 'Choose one offering.');
    const pkg = await Package.findByPk(packageId, { transaction });
    check(pkg?.status === 'active' && pkg.bookable_online && offeredAt(pkg, outletId),
      'Package unavailable at this outlet.');
    notes = ('[Package #' + pkg.id + ': ' + pkg.package_name + '] ' + notes).trim();
  } else if (online && !serviceId) {
    check(typeof body.service === 'string' && body.service.trim(), 'Choose a service.');
    const title = body.service.trim();
    const service = await Service.findOne({ where: { service_name: title }, transaction });
    if (service) serviceId = service.id;
    else notes = ('[Service: ' + title + '] ' + notes).trim();
  }
  const service = await resolveSelection(outletId, serviceId, staffId, transaction);
  const times = interval(body.appointmentDate || (online && body.date),
    body.startTime || (online && body.time), online ? null : body.endTime,
    service?.duration || (online ? 45 : null));
  const status = online ? 'requested' : body.status || 'confirmed';
  check(statuses.includes(status), 'Invalid status value.');
  const customer_id = await resolveClient(body, details, online, transaction);
  const appointment = await Appointment.create({
    ...details, ...times, customer_id, status, outlet_id: outletId,
    staff_id: staffId, service_id: serviceId, notes: notes || null,
  }, { transaction });
  return appointment.id;
}

const createBooking = online => async (req, res) => {
  try {
    const scope = online ? 'website' : 'staff-' + req.user.id;
    const id = await createOnce(req.body, scope, t => saveNew(req.body, online, t));
    const appointment = await Appointment.findOne({
      where: { id, ...req.appointmentScope },
      include: [
        { model: Customer, as: 'customer', attributes: ['id', 'name', 'phone', 'email'] },
        { model: Outlet, as: 'outlet', attributes: ['id', 'name', 'code'] },
        { model: Staff, as: 'staff', attributes: ['id', 'first_name', 'last_name'] },
        { model: Service, as: 'service', attributes: ['id', 'service_name', 'price', 'duration'] },
      ],
    });
    check(appointment, 'This request no longer has an available appointment. Please contact the salon.', 409);
    await applyOutletPrices([appointment]);
    if (online) {
      // Do not include an existing CRM profile in a public receipt.
      const { customer, staff, ...receipt } = appointment.toJSON();
      return res.status(201).json({ message: 'Appointment request received.', appointment: receipt });
    }
    return res.status(201).json(appointment);
  } catch (err) {
    return handleError(res, err);
  }
};

const createAppointment = createBooking(false);
const createPublicAppointment = createBooking(true);

// GET /api/appointments/public/services (Fetch available services and outlets for booking form)
const getPublicServicesAndOutlets = async (req, res) => {
  try {
    const [services, outlets, packages] = await Promise.all([
      Service.findAll({
        where: { status: 'active' },
        attributes: ['id', 'service_name', 'price', 'duration', 'category_id', 'assigned_outlet_ids'],
        order: [['service_name', 'ASC']],
      }),
      Outlet.findAll({
        where: { status: 'active' },
        attributes: ['id', 'name', 'code', 'city'],
      }),
      Package.findAll({
        where: { status: 'active', bookable_online: true },
        attributes: ['id', 'package_name', 'price', 'description', 'assigned_outlet_ids'],
      }),
    ]);

    const packageRows = await OutletPackagePrice.findAll();
    const packagePrices = new Map(packageRows.map(row => [row.outlet_id + "/" + row.package_id, Number(row.price)]));
    const prices = await pricesFor(outlets.map(o => o.id), services.map(s => s.id));
    return res.json({
      services: services.map(s => ({
        id: s.id,
        name: s.service_name,
        outletIds: s.assigned_outlet_ids,
        outletPrices: Object.fromEntries(outlets.map(o => [o.id, prices.get(o.id + '/' + s.id) ?? Number(s.price)])),
        price: Number(s.price),
        duration: s.duration,
      })),
      packages: (packages || []).map(p => ({
        id: p.id,
        name: p.package_name,
        outletPrices: Object.fromEntries(outlets.map(o => [o.id, packagePrices.get(o.id + "/" + p.id) ?? Number(p.price)])),
        outletIds: p.assigned_outlet_ids,
        price: Number(p.price),
      })),
      outlets: outlets.map(o => ({
        id: o.id,
        name: o.name,
        city: o.city,
      })),
    });
  } catch (err) {
    console.error('Error fetching public services:', err);
    return res.status(500).json({ message: 'Server error fetching booking options.' });
  }
};

// PATCH /api/appointments/:id/status
const updateAppointmentStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!statuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid status value.' });
    }

    const appointment = await Appointment.findOne({ where: { id: req.params.id, ...req.appointmentScope } });
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found.' });
    }

    await appointment.update({ status });
    return res.json(appointment);
  } catch (err) {
    console.error('Error updating appointment status:', err);
    return res.status(500).json({ message: 'Server error updating appointment status.' });
  }
};

// PUT /api/appointments/:id
const updateAppointment = async (req, res) => {
  try {
    const result = await sequelize.transaction(async transaction => {
      const apt = await Appointment.findOne({
        where: { id: req.params.id, ...req.appointmentScope }, ...updateLock(transaction),
      });
      check(apt, 'Appointment not found.', 404);
      const b = req.body;
      const {
        outletId = apt.outlet_id, staffId = apt.staff_id, serviceId = apt.service_id,
        customerId = apt.customer_id, customerName = apt.customer_name, customerPhone = apt.customer_phone,
        appointmentDate = apt.appointment_date, startTime = apt.start_time, status = apt.status,
      } = b;
      const outlet_id = optionalId(outletId);
      const staff_id = optionalId(staffId);
      const service_id = optionalId(serviceId);
      const customer_id = optionalId(customerId);
      const details = contact(customerName, customerPhone);
      check(outlet_id, 'Select an outlet.');
      check(statuses.includes(status), 'Invalid status value.');
      if (customer_id && customer_id !== apt.customer_id) {
        check(await Customer.findByPk(customer_id, { transaction }), 'Select a valid customer.');
      }
      const changed = service_id !== apt.service_id || clock(startTime) !== clock(apt.start_time);
      const moved = changed || appointmentDate !== apt.appointment_date ||
        outlet_id !== apt.outlet_id || staff_id !== apt.staff_id;
      const service = moved && await resolveSelection(outlet_id, service_id, staff_id, transaction);
      const end = b.endTime === undefined && !changed ? apt.end_time : b.endTime;
      check(b.notes == null || typeof b.notes === 'string', 'Enter valid appointment notes.');
      const times = interval(appointmentDate, startTime, end, service?.duration);
      return apt.update({
        ...details, ...times, outlet_id, customer_id, staff_id, service_id, status,
        ...(b.notes !== undefined && { notes: b.notes }),
      }, { transaction });
    });
    return res.json(result);
  } catch (err) {
    return handleError(res, err);
  }
};

// DELETE /api/appointments/:id
const deleteAppointment = async (req, res) => {
  try {
    const appointment = await Appointment.findOne({ where: { id: req.params.id, ...req.appointmentScope } });
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found.' });
    }
    await appointment.destroy();
    return res.json({ message: 'Appointment deleted successfully.' });
  } catch (err) {
    console.error('Error deleting appointment:', err);
    return res.status(500).json({ message: 'Server error deleting appointment.' });
  }
};

module.exports = {
  getAppointments,
  getAppointmentById,
  createAppointment,
  createPublicAppointment,
  getPublicServicesAndOutlets,
  updateAppointmentStatus,
  updateAppointment,
  deleteAppointment,
};
