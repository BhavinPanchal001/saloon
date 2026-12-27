const { Op } = require('sequelize');
const { checkOutlet } = require('../services/hrAccess');
const { businessDate } = require('../utils/reportDates');
const { D, money } = require('../services/inventoryCostService');
const {
  Outlet,
  Staff,
  Service,
  Package,
  Bill,
  BillLineItem,
  MonthlyBudget,
  OutletServicePrice,
  OutletPackagePrice,
} = require('../models');

const getDashboardSummary = async (req, res) => {
  try {
    const { outletId } = req.query;

    const requested = outletId && !['all','undefined'].includes(outletId) ? outletId : null;
    if (requested) checkOutlet(req.hrActor,requested);
    const targetOutletId = req.hrActor.owner ? (requested ? Number(requested) : null) : req.hrActor.outlet;
    const isOutletFiltered = targetOutletId != null;

    // 1. Stat Row Counts
    // Active Outlets is a global system metric showing total active outlets in the organization
    const activeOutlets = await Outlet.count({ where: { status: 'active', ...(!req.hrActor.owner ? {id:targetOutletId} : {}) } });

    // Staff count for target outlet (or total if 'all' selected)
    const staffWhere = isOutletFiltered ? { assigned_outlet_id: targetOutletId } : {};
    const staffCount = await Staff.count({ where: staffWhere });

    // Catalog live services and packages count
    const scopedCatalogCount = async Model => {
      if (req.hrActor.owner) return Model.count({where:{status:'active'}});
      const rows = await Model.findAll({where:{status:'active'},attributes:['assigned_outlet_ids']});
      return rows.filter(row => !row.assigned_outlet_ids?.length ||
        row.assigned_outlet_ids.map(Number).includes(Number(targetOutletId))).length;
    };
    const serviceCount = await scopedCatalogCount(Service);
    const packageCount = await scopedCatalogCount(Package);

    // Monthly Budget for target outlet (or total if 'all' selected)
    const now = new Date();
    const today = businessDate(now);
    const currentMonthKey = today.slice(0,7);
    const budgetWhere = { month_key: currentMonthKey };
    if (isOutletFiltered) {
      budgetWhere.outlet_id = targetOutletId;
    }
    const budgets = await MonthlyBudget.findAll({ where: budgetWhere });
    const totalBudget = budgets.reduce((sum, b) => sum + Number(b.amount || 0), 0);

    // 2. Load Completed / Paid Bills strictly filtered by target outlet
    const billWhere = {
      status: { [Op.in]: ['paid', 'completed'] },
    };
    if (isOutletFiltered) {
      billWhere.outlet_id = targetOutletId;
    }

    const allBills = await Bill.findAll({
      where: billWhere,
      include: [{ model: BillLineItem, as: 'lineItems' }],
      order: [['created_at', 'DESC']],
    });

    // Summary Card Calculations for target outlet
    const totalRevenue = allBills.reduce((sum, b) => sum + Number(b.total || 0), 0);
    const totalBills = allBills.filter(bill => !bill.original_bill_id).length;
    const avgBillValue = totalBills > 0 ? Number(money(D(totalRevenue).div(totalBills))) : 0;

    let totalServices = 0;
    allBills.forEach((b) => {
      (b.lineItems || []).forEach((item) => {
        if (item.item_type === 'service') {
          totalServices += Number(item.qty || 1);
        }
      });
    });

    const customerSet = new Set();
    allBills.forEach((b) => {
      if (b.original_bill_id) return;
      const identifier = (b.customer_phone || b.customer_name || '').trim().toLowerCase();
      if (identifier) {
        customerSet.add(identifier);
      }
    });
    const customerCount = customerSet.size;

    // Date boundaries for growth calculations
    const previousMonthDate = new Date(today+'T00:00:00Z');
    previousMonthDate.setUTCDate(1);
    previousMonthDate.setUTCMonth(previousMonthDate.getUTCMonth()-1);
    const previousMonthKey = previousMonthDate.toISOString().slice(0,7);
    const billDay = b => businessDate(new Date(b.createdAt || b.created_at));
    const currentMonthBills = allBills.filter(b => billDay(b).slice(0,7) === currentMonthKey);
    const previousMonthBills = allBills.filter(b => billDay(b).slice(0,7) === previousMonthKey);

    const currMonthRevenue = currentMonthBills.reduce((sum, b) => sum + Number(b.total || 0), 0);
    const prevMonthRevenue = previousMonthBills.reduce((sum, b) => sum + Number(b.total || 0), 0);
    const revenueGrowth = prevMonthRevenue > 0
      ? parseFloat((((currMonthRevenue - prevMonthRevenue) / prevMonthRevenue) * 100).toFixed(1))
      : (currMonthRevenue > 0 ? 100.0 : 0.0);

    let currMonthServices = 0;
    currentMonthBills.forEach((b) => {
      (b.lineItems || []).forEach((item) => {
        if (item.item_type === 'service') currMonthServices += Number(item.qty || 1);
      });
    });

    let prevMonthServices = 0;
    previousMonthBills.forEach((b) => {
      (b.lineItems || []).forEach((item) => {
        if (item.item_type === 'service') prevMonthServices += Number(item.qty || 1);
      });
    });

    const serviceGrowth = prevMonthServices > 0
      ? parseFloat((((currMonthServices - prevMonthServices) / prevMonthServices) * 100).toFixed(1))
      : (currMonthServices > 0 ? 100.0 : 0.0);

    let newCustomers = 0;
    customerSet.forEach((custIdent) => {
      const hasPriorBill = allBills.some((b) => {
        const d = new Date(b.createdAt || b.created_at);
        const ident = (b.customer_phone || b.customer_name || '').trim().toLowerCase();
        return ident === custIdent && businessDate(d).slice(0,7) < currentMonthKey;
      });
      if (!hasPriorBill) {
        newCustomers++;
      }
    });

    // 3. Weekly Revenue Chart Data (Current Week Mon-Sun)
    const daysName = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const monday = new Date(today+'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay()+6)%7));
    const weeklyChartData = daysName.map((dayName,index) => {
      const day = new Date(monday);
      day.setUTCDate(day.getUTCDate()+index);
      const key = day.toISOString().slice(0,10);
      const dayRevenue = allBills.filter(b => billDay(b) === key).reduce((s,b)=>s+Number(b.total || 0),0);
      return {day:dayName,revenue:dayRevenue};
    });

    // 4. Today's Orders (Malaysia business calendar)
    const todayBills = allBills.filter(b => billDay(b) === today);

    const todayCount = todayBills.length;
    const todayRevenue = todayBills.reduce((sum, b) => sum + Number(b.total || 0), 0);
    const recentBills = allBills.slice(0, 5).map((b) => ({
      id: b.id,
      billNumber: b.bill_number,
      customer: b.customer_name,
      total: Number(b.total),
      paymentMethod: b.payment_method,
      status: b.status,
    }));

    // 5. Line Item Aggregations (filtered by target outlet)
    const serviceMap = {};
    const staffMap = {};
    const packageMap = {};

    allBills.forEach((b) => {
      (b.lineItems || []).forEach((item) => {
        const itemRev = Number(item.price || 0) * (item.qty || 1);
        const itemQty = Number(item.qty || 1);

        if (item.item_type === 'service') {
          const name = item.item_name || 'Unknown Service';
          if (!serviceMap[name]) serviceMap[name] = { name, count: 0, revenue: 0 };
          serviceMap[name].count += itemQty;
          serviceMap[name].revenue += itemRev;
        } else if (item.item_type === 'package') {
          const name = item.item_name || 'Unknown Package';
          if (!packageMap[name]) packageMap[name] = { name, sold: 0, revenue: 0 };
          packageMap[name].sold += itemQty;
          packageMap[name].revenue += itemRev;
        }

        if (item.staff_assigned) {
          const staffName = item.staff_assigned;
          if (!staffMap[staffName]) staffMap[staffName] = { name: staffName, services: 0, revenue: 0, rating: 5.0 };
          staffMap[staffName].services += itemQty;
          staffMap[staffName].revenue += itemRev;
        }
      });
    });

    const servicePerformance = Object.values(serviceMap)
      .sort((a, b) => b.revenue - a.revenue)
      .map((s) => ({ ...s, growth: 0 }));

    const staffPerformance = Object.values(staffMap)
      .sort((a, b) => b.revenue - a.revenue);

    const packageSales = Object.values(packageMap)
      .sort((a, b) => b.revenue - a.revenue)
      .map((p) => ({ ...p, trend: 'up' }));

    return res.json({
      metrics: {
        activeOutlets,
        staffCount,
        serviceCount,
        packageCount,
        totalBudget,
      },
      summary: {
        totalRevenue,
        revenueGrowth,
        totalServices,
        serviceGrowth,
        avgBillValue,
        customerCount,
        newCustomers,
      },
      revenueChart: weeklyChartData,
      todayOrders: {
        todayCount,
        todayRevenue,
        recentBills,
      },
      servicePerformance,
      staffPerformance,
      packageSales,
    });
  } catch (err) {
    console.error('Error fetching dashboard summary:', err);
    return res.status(err.status || 500).json({ message: err.status ? err.message : 'Server error fetching dashboard summary.' });
  }
};

module.exports = { getDashboardSummary };
