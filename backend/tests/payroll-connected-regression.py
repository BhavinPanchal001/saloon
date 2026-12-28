"""Independent Chromium tests against isolated SQL/API with a genuine linked manager login."""
import json
import sys
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

config = json.load(sys.stdin)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=config['browser'], args=['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    manager = browser.new_page()
    manager.set_default_timeout(15000)
    try:
        manager.goto(config['url'] + '/login')
        manager.get_by_label('Email address').fill(config['email'])
        manager.get_by_label('Password', exact=True).fill(config['password'])
        manager.get_by_role('button', name='Sign in', exact=True).click()
        manager.wait_for_url('**/dashboard')
        # Test actual manager URL bypass attempts; the POS roster API stays available.
        for path in ['/staff', '/staff/add', '/staff/1', '/staff/edit/1', '/contracts/list',
                     '/contracts/new', '/contracts/view/1', '/contracts/masters',
                     '/attendance', '/attendance/summary']:
            manager.goto(config['url'] + path)
            manager.wait_for_url('**/dashboard')
            expect(manager.get_by_role('link', name='Salary & Payroll', exact=True)).to_be_visible()
        print('Browser: manager direct HR route bypass attempts redirected')
        # Reproduce the disconnected outlet request observed on live Chrome.
        errors = []
        manager.on('pageerror', lambda error: errors.append(str(error)))
        manager.route('**/api/outlets', lambda route: route.abort())
        manager.reload()
        expect(manager.get_by_text('Outlet #1', exact=True)).to_be_visible()
        assert not any('replace is not a function' in error for error in errors), errors
        manager.unroute('**/api/outlets')
        manager.reload()
        expect(manager.get_by_text('Outlet #1', exact=True)).not_to_be_visible()
        print('Browser: numeric outlet fallback on failure and recovered outlet lookup passed')
        manager.get_by_role('link', name='Salary & Payroll', exact=True).click()
        manager.wait_for_url('**/payroll')
        manager.get_by_label('Payroll month').fill('2025-01')
        row = manager.get_by_role('row').filter(has_text='Renamed Reference')
        expect(row).to_contain_text('RM 3,000.00')
        expect(manager.get_by_text('Foreign Employee', exact=True)).to_have_count(0)
        row.get_by_role('button', name='View details').click()
        manager.get_by_role('button', name='Refresh saved calculation').wait_for()
        expect(manager.get_by_role('button', name='Finalize', exact=True)).to_be_disabled()
        manager.get_by_role('button', name='Refresh saved calculation').click()
        manager.get_by_text('RM 3,000.00', exact=True).first.wait_for()
        manager.on('dialog', lambda dialog: dialog.accept())
        manager.get_by_role('button', name='Finalize', exact=True).click()
        manager.get_by_text('Salary finalized. Payment has not been recorded.').wait_for()
        manager.get_by_role('button', name='Mark as Paid', exact=True).click()
        manager.get_by_label('Payment method').select_option('other')
        manager.get_by_label('Payment date').fill('2025-02-01')
        manager.get_by_label('Reference (optional)').fill('QA-MANAGER-JAN')
        manager.get_by_role('button', name='Confirm payment record').click()
        manager.get_by_text('Payment recorded. No money was transferred.').wait_for()
        expect(manager.get_by_role('button',name='Mark as Paid',exact=True)).to_have_count(0)
        manager.get_by_role('button',name='Payroll overview').click()
        manager.reload()
        manager.get_by_label('Payroll month').fill('2025-01')
        expect(row).to_contain_text('2025-02-01')
        print('Browser: real linked manager login, navigation, scoped draft, refresh, approval, payment and reload passed')
        manager.close()
        owner = browser.new_page(timezone_id='Asia/Kolkata', permissions=['camera'])
        owner.set_default_timeout(15000)
        session = {'state': {'isAuthenticated': True, 'user': {'id': 1, 'name': 'Test', 'role': 'super_admin',
                  'permissions': ['*'], 'token': config['token']}}, 'version': 0}
        owner.add_init_script("localStorage.setItem('glowy-auth', JSON.stringify(" + json.dumps(session) + "))")
        # Force the outlet-list response to arrive AFTER the bill response.
        owner.route('**/api/outlets', lambda route: (owner.wait_for_timeout(600), route.continue_()))
        owner.goto(config['url']+'/pos?editBillId='+str(config['otherBillId']))
        expect(owner.get_by_label('Billing outlet')).to_have_value(str(config['otherOutletId']))
        expect(owner.get_by_label('Billing outlet')).to_be_disabled()
        expect(owner.get_by_label('Send on WhatsApp')).not_to_be_checked()
        expect(owner.get_by_text('Other commissioned service', exact=True).first).to_be_visible()
        owner.wait_for_timeout(900)
        expect(owner.get_by_label('Billing outlet')).to_have_value(str(config['otherOutletId']))
        owner.get_by_role('button', name='Cancel Editing').click()
        expect(owner.get_by_label('Billing outlet')).to_be_enabled()
        print('Browser: delayed outlet response preserves original invoice outlet and messaging opt-in')
        search = owner.get_by_placeholder('Search by item name, service, package or scan barcode (F2)')
        search.fill('Other commissioned service')
        expect(owner.get_by_text('Other commissioned service',exact=True).first).to_be_visible()
        search.press('Enter')
        expect(owner.get_by_text('Assign talent to commissioned services before checkout',exact=True)).to_be_visible()
        expect(owner.get_by_role('button',name='Complete Billing',exact=False)).to_be_disabled()
        print('Browser: commissioned service without assigned talent cannot complete billing')
        owner.goto(config['url']+'/contracts/list')
        expect(owner.get_by_text('QA-BIO-1',exact=True)).to_be_visible()
        expect(owner.get_by_text('QA-BIO-2',exact=True)).to_be_visible()
        expect(owner.get_by_text('EMP001',exact=True)).to_have_count(0)
        expect(owner.get_by_text('ended',exact=True)).to_be_visible()
        print('Browser: distinct real contract identities and historical ended status passed')
        # Actual billing UI filtering: bill is at 00:00 MYT May 1, still April 30 in India/UTC.
        owner.goto(config['url']+'/pos/bills')
        bill_row = owner.get_by_role('row').filter(has_text=config['otherBillNumber'])
        expect(bill_row).to_be_visible()
        owner.locator('input[title="From date"]').fill('2025-05-01')
        owner.locator('input[title="To date"]').fill('2025-05-01')
        expect(bill_row).to_be_visible()
        expect(bill_row).to_contain_text('01 May 2025')
        owner.locator('input[title="From date"]').fill('2025-04-30')
        owner.locator('input[title="To date"]').fill('2025-04-30')
        expect(bill_row).to_have_count(0)
        print('Browser: bill dated and filtered by Malaysia midnight despite India browser timezone')

        # Read an actual open shift and a genuinely closed isolated shift through history.
        owner.goto(config['url']+'/pos-management/shift-history')
        open_row = owner.get_by_role('row').filter(has_text='Shift #'+str(config['openShiftId'])+' ')
        expect(open_row).to_be_visible()
        open_row.get_by_role('button',name='Report').click()
        expect(owner.get_by_role('heading',name='Active Shift — X-Report')).to_be_visible()
        expect(owner.get_by_role('heading',name='MID-SHIFT X-REPORT')).to_be_visible()
        expect(owner.get_by_text('Still open',exact=True)).to_be_visible()
        expect(owner.get_by_text('Not counted',exact=True)).to_be_visible()
        expect(owner.get_by_text('Not finalized',exact=True)).to_be_visible()
        expect(owner.get_by_role('button',name='Send WhatsApp',exact=True)).to_have_count(0)
        expect(owner.get_by_role('heading',name='Shift Closed — Z-Report')).to_have_count(0)
        expect(owner.get_by_text('Expected Cash:',exact=True).locator('..')).to_contain_text('RM 194.40')
        owner.get_by_role('button',name='Close report',exact=True).click()
        closed_row = owner.get_by_role('row').filter(has_text='Shift #'+str(config['closedShiftId'])+' ')
        expect(closed_row).to_be_visible()
        closed_row.get_by_role('button',name='Report').click()
        expect(owner.get_by_role('heading',name='Shift Closed — Z-Report')).to_be_visible()
        expect(owner.get_by_role('heading',name='END OF SHIFT Z-REPORT')).to_be_visible()
        expect(owner.get_by_text('Actual Cash Counted:',exact=True).locator('..')).to_contain_text('RM 0.00')
        expect(owner.get_by_text('Expected Cash:',exact=True).locator('..')).to_contain_text('RM 12.34')
        expect(owner.get_by_text('Variance (Over/Short):',exact=True).locator('..')).to_contain_text('RM -12.34')
        expect(owner.get_by_role('button',name='Send WhatsApp',exact=True)).to_be_visible()
        owner.get_by_role('button',name='Close shift report').click()
        expect(owner.get_by_role('heading',name='Shift Closed — Z-Report')).to_have_count(0)
        print('Browser: open shift X-report is non-final, closed Z-report preserves zero count and variance, and dispatch control is closed-only')

        # Form must not submit when navigating from auth to bank tab.
        owner.goto(config['url']+'/staff/edit/'+str(config['collaboratorId']))
        owner.get_by_role('button',name='System Access').click()
        owner.get_by_role('button',name='Next Step').click()
        expect(owner.get_by_role('button',name='Update Employee')).to_be_visible()
        assert '/staff/edit/' in owner.url
        print('Browser: employee Next Step advances without accidental submission')
        # Use Chromium fake media, never a physical camera or user photo.
        owner.goto(config['url']+'/attendance')
        owner.get_by_placeholder('Search employee name, role or outlet...').fill('Camera QA')
        expect(owner.get_by_text('Camera QA',exact=True)).to_be_visible()
        def punch(button, action):
            owner.get_by_role('button',name=button,exact=True).click()
            # MYT clock should be within one minute of actual Kuala Lumpur time.
            now = datetime.now(ZoneInfo('Asia/Kuala_Lumpur'))
            valid = [(now+timedelta(minutes=i)).strftime('%H:%M')+' MYT' for i in [-1,0,1]]
            clock = owner.get_by_text(' MYT',exact=False)
            expect(clock).to_be_visible()
            assert clock.inner_text() in valid, clock.inner_text()
            take = owner.get_by_role('button',name='Take Photo & '+action)
            expect(take).to_be_enabled()
            take.click()
            owner.get_by_role('button',name='Confirm '+action,exact=True).click()
            expect(owner.get_by_role('heading',name=action,exact=True)).to_have_count(0)
        punch('Check In','Check In')
        punch('Break','Break In')
        punch('End Break','Break Out')
        punch('Check Out','Check Out')
        expect(owner.get_by_text('Out:',exact=False)).to_be_visible()
        print('Browser: MYT clock, synthetic camera check-in, break in/out and checkout passed')

    except Exception:
        page = manager if not manager.is_closed() else owner
        print(page.url, page.locator('body').inner_text()[-1600:])
        raise
    finally:
        browser.close()
