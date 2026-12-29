require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const { jwtSecretError } = require('./config/jwtSecret');
const secretError = jwtSecretError(process.env.JWT_SECRET, process.env.NODE_ENV);
if (secretError) {
  console.error(secretError);
  process.exit(1);
}
const { execSync } = require('child_process');
const os = require('os');
const http = require('http');
const app = require('./app');
const { sequelize } = require('./models');
const { initSocket } = require('./services/socketService');
const { whatsappService } = require('./services/whatsappService');

const PORT = process.env.PORT || 5001;

const killPortIfBusy = (port) => {
  try {
    if (os.platform() === 'win32') {
      // Windows: use netstat + taskkill
      const result = execSync(
        `netstat -ano | findstr :${port} | findstr LISTENING`,
        { stdio: 'pipe' }
      ).toString().trim();
      if (result) {
        const lines = result.split('\n');
        const pids = [...new Set(lines.map(l => l.trim().split(/\s+/).pop()).filter(Boolean))];
        for (const pid of pids) {
          if (pid && pid !== '0') {
            console.log(`Port ${port} in use by PID ${pid}. Killing...`);
            try {
              execSync(`taskkill /F /PID ${pid}`, { stdio: 'pipe' });
              console.log(`PID ${pid} killed. Port ${port} is now free.`);
            } catch (_) { /* process may have already exited */ }
          }
        }
      }
    } else {
      // macOS / Linux: use lsof + kill
      const pid = execSync(`lsof -t -i:${port}`, { stdio: 'pipe' }).toString().trim();
      if (pid) {
        console.log(`Port ${port} in use by PID ${pid}. Killing...`);
        execSync(`kill -9 ${pid}`, { stdio: 'pipe' });
        console.log(`PID ${pid} killed. Port ${port} is now free.`);
      }
    }
  } catch (_) {
    // Port is already free — nothing to do
  }
};

const startServer = async () => {
  try {
    killPortIfBusy(PORT);

    await sequelize.authenticate();
    console.log('Database connection established successfully.');

    const queryInterface = sequelize.getQueryInterface();
    await require('./migrations/20261119000000-create-salary-calculations').up(queryInterface, require('sequelize').DataTypes);
    await require('./migrations/20261119000001-create-salary-settings').up(queryInterface, require('sequelize').DataTypes);
    await require('./migrations/20261214000000-add-staff-service-bonus').up(queryInterface, require('sequelize').DataTypes);
    if (sequelize.getDialect() === 'mssql') {
      await require('./services/sqlServerSchema').initializeSqlServer();
    } else {
    await require('./migrations/20261029000000-link-staff-users').up(queryInterface, require('sequelize').DataTypes);
    await require('./migrations/20261029000001-static-employee-access-role').up(queryInterface, require('sequelize').DataTypes);
    await require('./migrations/20261029000002-contract-view-settings').up(queryInterface, require('sequelize').DataTypes);
    await require('./migrations/20261029000003-effective-contracts-payroll').up(queryInterface, require('sequelize').DataTypes);
    await require('./migrations/20261029000004-contract-documents').up(queryInterface, require('sequelize').DataTypes);

    // Ensure new tables exist before alter sync
    const tablesBeforeSync = await queryInterface.showAllTables();
    if (tablesBeforeSync.includes('bills')) {
      await require('./migrations/20261125000000-add-sale-returns').up(queryInterface, require('sequelize').DataTypes);
    }
    if (tablesBeforeSync.includes('bill_line_items')) {
      await require('./migrations/20261119000000-add-bill-line-staff-effort').up(queryInterface, require('sequelize').DataTypes);
    }
    if (!tablesBeforeSync.includes('loyalty_tiers')) {
      console.log('[Migration] Creating loyalty_tiers table...');
      const LoyaltyTier = require('./models/LoyaltyTier');
      await LoyaltyTier.sync();
    }
    if (!tablesBeforeSync.includes('customers')) {
      console.log('[Migration] Creating customers table...');
      const Customer = require('./models/Customer');
      await Customer.sync();
    }
    if (!tablesBeforeSync.includes('appointments')) {
      console.log('[Migration] Creating appointments table...');
      const Appointment = require('./models/Appointment');
      await Appointment.sync();
    }

    if (!tablesBeforeSync.includes('pos_terminals')) {
      console.log('[Migration] Creating pos_terminals table...');
      const PosTerminal = require('./models/PosTerminal');
      await PosTerminal.sync();
    }
    if (!tablesBeforeSync.includes('pos_shifts')) {
      console.log('[Migration] Creating pos_shifts table...');
      const PosShift = require('./models/PosShift');
      await PosShift.sync();
    }
    if (!tablesBeforeSync.includes('pos_shift_movements')) {
      console.log('[Migration] Creating pos_shift_movements table...');
      const PosShiftMovement = require('./models/PosShiftMovement');
      await PosShiftMovement.sync();
    }

    if (!tablesBeforeSync.includes('loyalty_ledgers')) {
      console.log('[Migration] Creating loyalty_ledgers table...');
      const LoyaltyLedger = require('./models/LoyaltyLedger');
      await LoyaltyLedger.sync();
    }
    if (!tablesBeforeSync.includes('reward_settings')) {
      console.log('[Migration] Creating reward_settings table...');
      const RewardSetting = require('./models/RewardSetting');
      await RewardSetting.sync();
    }
    if (!tablesBeforeSync.includes('customer_vouchers')) {
      console.log('[Migration] Creating customer_vouchers table...');
      const CustomerVoucher = require('./models/CustomerVoucher');
      await CustomerVoucher.sync();
    }

    // Ensure columns exist on customers and bills tables
    try {
      const [custCols] = await sequelize.query("SHOW COLUMNS FROM customers");
      const custColNames = custCols.map(c => c.Field);
      if (!custColNames.includes('loyalty_tier_id')) {
        console.log('[Migration] Adding loyalty_tier_id column to customers table...');
        await sequelize.query("ALTER TABLE customers ADD COLUMN `loyalty_tier_id` INT UNSIGNED NULL");
      }

      const [columns] = await sequelize.query("SHOW COLUMNS FROM bills");
      const colNames = columns.map(c => c.Field);
      if (!colNames.includes('pos_terminal_id')) {
        console.log('[Migration] Adding pos_terminal_id column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `pos_terminal_id` INT UNSIGNED NULL");
      }
      if (!colNames.includes('pos_shift_id')) {
        console.log('[Migration] Adding pos_shift_id column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `pos_shift_id` INT UNSIGNED NULL");
      }
      if (!colNames.includes('points_earned')) {
        console.log('[Migration] Adding points_earned column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `points_earned` INT DEFAULT 0");
      }
      if (!colNames.includes('points_redeemed')) {
        console.log('[Migration] Adding points_redeemed column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `points_redeemed` INT DEFAULT 0");
      }
      if (!colNames.includes('points_discount_amount')) {
        console.log('[Migration] Adding points_discount_amount column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `points_discount_amount` DECIMAL(12,2) DEFAULT 0");
      }
      if (!colNames.includes('voucher_id')) {
        console.log('[Migration] Adding voucher_id column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `voucher_id` INT UNSIGNED NULL");
      }
      if (!colNames.includes('voucher_code')) {
        console.log('[Migration] Adding voucher_code column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `voucher_code` VARCHAR(50) NULL");
      }
      if (!colNames.includes('voucher_discount_amount')) {
        console.log('[Migration] Adding voucher_discount_amount column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `voucher_discount_amount` DECIMAL(12,2) DEFAULT 0");
      }
      if (!colNames.includes('awarded_voucher_id')) {
        console.log('[Migration] Adding awarded_voucher_id column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `awarded_voucher_id` INT UNSIGNED NULL");
      }
      if (!colNames.includes('awarded_voucher_code')) {
        console.log('[Migration] Adding awarded_voucher_code column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `awarded_voucher_code` VARCHAR(50) NULL");
      }
      if (!colNames.includes('awarded_voucher_amount')) {
        console.log('[Migration] Adding awarded_voucher_amount column to bills table...');
        await sequelize.query("ALTER TABLE bills ADD COLUMN `awarded_voucher_amount` DECIMAL(12,2) DEFAULT 0");
      }

      // Check customer_vouchers table for issued_from_bill_id
      const [vchCols] = await sequelize.query("SHOW COLUMNS FROM customer_vouchers");
      const vchColNames = vchCols.map(c => c.Field);
      if (!vchColNames.includes('issued_from_bill_id')) {
        console.log('[Migration] Adding issued_from_bill_id column to customer_vouchers table...');
        await sequelize.query("ALTER TABLE customer_vouchers ADD COLUMN `issued_from_bill_id` INT UNSIGNED NULL");
      }
      const custIdCol = vchCols.find(c => c.Field === 'customer_id');
      if (custIdCol && custIdCol.Null === 'NO') {
        console.log('[Migration] Modifying customer_id in customer_vouchers to allow NULL...');
        await sequelize.query("ALTER TABLE customer_vouchers MODIFY customer_id INT UNSIGNED NULL");
      }

      // Check staff_members table for status column
      const [staffCols] = await sequelize.query("SHOW COLUMNS FROM staff_members");
      const staffColNames = staffCols.map(c => c.Field);
      if (!staffColNames.includes('status')) {
        console.log('[Migration] Adding status column to staff_members table...');
        await sequelize.query("ALTER TABLE staff_members ADD COLUMN `status` ENUM('active', 'inactive') DEFAULT 'inactive'");
      }

      // Sync staff active status according to active contracts
      try {
        const todayStr = new Date().toISOString().split('T')[0];
        const [activeContractRows] = await sequelize.query(`
          SELECT DISTINCT employee_id FROM contracts 
          WHERE status = 'active' 
            AND start_date <= '${todayStr}' 
            AND (end_date IS NULL OR end_date >= '${todayStr}')
        `);
        const activeIds = activeContractRows.map(r => r.employee_id).filter(Boolean);
        if (activeIds.length > 0) {
          await sequelize.query(`UPDATE staff_members SET status = 'active' WHERE id IN (${activeIds.join(',')})`);
          await sequelize.query(`UPDATE staff_members SET status = 'inactive' WHERE id NOT IN (${activeIds.join(',')})`);
        } else {
          await sequelize.query(`UPDATE staff_members SET status = 'inactive'`);
        }
        console.log(`[Sync] Updated staff active status according to contracts. Active staff count: ${activeIds.length}.`);
      } catch (syncStaffErr) {
        console.warn('[Sync Warning] Staff status sync:', syncStaffErr.message);
      }

      // Check attendances table status column to allow weekly_off
      try {
        await sequelize.query("ALTER TABLE attendances MODIFY COLUMN `status` ENUM('present', 'absent', 'half_day', 'paid_leave', 'weekly_off', 'not_marked') DEFAULT 'not_marked'");
      } catch (_) {}
    } catch (colErr) {
      console.error('[Migration Warning] Checking/adding columns:', colErr.message);
    }

    // Automatic cleanup of duplicate indexes created by past alter syncs (e.g. code_2, email_3, etc.)
    try {
      const [allTables] = await sequelize.query('SHOW TABLES');
      const dbCol = Object.keys(allTables[0] || {})[0];
      if (dbCol) {
        for (const row of allTables) {
          const tableName = row[dbCol];
          const [indexes] = await sequelize.query(`SHOW INDEX FROM \`${tableName}\``);
          const uniqueKeyNames = [...new Set(indexes.map(i => i.Key_name))];
          const dupKeys = uniqueKeyNames.filter(k => k !== 'PRIMARY' && /_\d+$/.test(k) && !k.includes('ibfk'));
          for (const keyName of dupKeys) {
            try {
              await sequelize.query(`ALTER TABLE \`${tableName}\` DROP INDEX \`${keyName}\``);
            } catch (_) {}
          }
        }
      }
    } catch (_) {}

    // Ensure models & tables exist without creating redundant unique indexes
    try {
      await sequelize.sync();
      console.log('Database models synchronized successfully.');
    } catch (syncErr) {
      console.warn('Sequelize sync notice (tables ready):', syncErr.message);
    }

    await require('./services/freezeContractTerms').freezeContractTerms();

    // Seed Default Walk-in Guest customer
    try {
      const { Customer } = require('./models');
      const [defaultGuest, created] = await Customer.findOrCreate({
        where: { phone: '0000000000' },
        defaults: {
          name: 'Walk-in Guest',
          phone: '0000000000',
          email: 'walkin@glowy.local',
          gender: 'female',
          credit_balance: 0.00,
        },
      });
      if (created) {
        console.log('[Seed] Created default Walk-in Guest customer (ID: ' + defaultGuest.id + ').');
      }
    } catch (guestErr) {
      console.error('[Seed Error] Failed to seed Walk-in Guest customer:', guestErr.message);
    }

    // Run migration check for services table
    const tableInfo = await queryInterface.describeTable('services');
    if (!tableInfo.assigned_outlet_ids) {
      console.log('[Migration] Adding column assigned_outlet_ids to services...');
      const { DataTypes } = require('sequelize');
      await queryInterface.addColumn('services', 'assigned_outlet_ids', {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: null,
      });
      console.log('[Migration] Column assigned_outlet_ids added successfully.');
    }

    // Run migration check for purchase_orders table
    const poTableInfo = await queryInterface.describeTable('purchase_orders');
    if (!poTableInfo.outlet_id) {
      console.log('[Migration] Adding column outlet_id to purchase_orders...');
      const { DataTypes } = require('sequelize');
      await queryInterface.addColumn('purchase_orders', 'outlet_id', {
        type: sequelize.getDialect() === 'mssql' ? DataTypes.INTEGER : DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
      });
      console.log('[Migration] Column outlet_id added successfully to purchase_orders.');
    }

    // Run migration check for coupons table
    const tables = await queryInterface.showAllTables();
    if (!tables.includes('coupons')) {
      console.log('[Migration] Creating coupons table...');
      const { Coupon } = require('./models');
      await Coupon.sync();
      console.log('[Migration] Table coupons created successfully.');
    }
 if (!tables.includes('customer_ledgers')) {
      console.log('[Migration] Creating customer_ledgers table...');
      const CustomerLedger = require('./models/CustomerLedger');
      await CustomerLedger.sync();
      console.log('[Migration] Table customer_ledgers created successfully.');
    }
    // Run migration check for admins table
    const adminsTableInfo = await queryInterface.describeTable('admins');
    if (!adminsTableInfo.outlet_id) {
      console.log('[Migration] Adding column outlet_id to admins...');
      const { DataTypes } = require('sequelize');
      await queryInterface.addColumn('admins', 'outlet_id', {
        type: sequelize.getDialect() === 'mssql' ? DataTypes.INTEGER : DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
      });
      console.log('[Migration] Column outlet_id added successfully to admins.');
    }

    }

    await require('./migrations/20261227000000-payroll-records').up(queryInterface, require('sequelize').DataTypes);
    await require('./migrations/20261230000000-auth-login-challenges').up(queryInterface, require('sequelize').DataTypes);
    const server = http.createServer(app);
    initSocket(server, { corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173' });

    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
      whatsappService.init();
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is still in use after kill attempt. Exiting...`);
        process.exit(1);
      } else {
        throw err;
      }
    });

    const shutdown = () => {
      server.close(() => {
        process.exit(0);
      });
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  } catch (error) {
    console.error('Unable to connect to the database:', error);
    process.exit(1);
  }
};

startServer();
