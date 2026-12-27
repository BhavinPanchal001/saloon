"""Independent Chromium tests against isolated SQL/API with a genuine linked manager login."""
import json
import sys
from playwright.sync_api import sync_playwright, expect

config = json.load(sys.stdin)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=config['browser'], args=['--no-sandbox'])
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
        owner = browser.new_page()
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
    except Exception:
        page = manager if not manager.is_closed() else owner
        print(page.url, page.locator('body').inner_text()[-1600:])
        raise
    finally:
        browser.close()
