"""Optional Chromium check. The isolated API runner supplies a synthetic admin session via stdin."""
import datetime
import json
import sys
from playwright.sync_api import sync_playwright, expect

config = json.load(sys.stdin)
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=config['browser'], args=['--no-sandbox'])
    page = browser.new_page()
    page.set_default_timeout(15000)
    page.on('pageerror', lambda error: print('Page error', error))
    session = {'state': {'isAuthenticated': True, 'user': {'id': 1, 'name': 'Test', 'role': 'super_admin',
               'permissions': ['*'], 'token': config['token']}}, 'version': 0}
    page.add_init_script("localStorage.setItem('glowy-auth', JSON.stringify(" + json.dumps(session) + "))")
    def button(name):
        return page.get_by_role('button', name=name, exact=True)
    try:
        page.goto(config['url'] + '/payroll')
        page.get_by_label('Payroll month').fill('2025-04')
        page.locator('td', has_text='RM 2,885.54').wait_for()
        with page.expect_download() as download:
            button('Export summary').click()
        csv = download.value.path().read_text()
        assert '"3009.00","123.46","2885.54"' in csv, csv
        button('View details').click()
        button('Payroll overview').wait_for()
        assert 'RM 2,885.54' in page.locator('body').inner_text()
        assert not button('Finalize').count()
        button('Payroll overview').click()
        page.get_by_label('Payroll month').fill('2025-03')
        button('Calculate').click()
        button('Save draft').wait_for()
        assert button('Finalize').is_disabled()
        button('Save draft').click()
        page.get_by_text('Calculation saved as a draft.').wait_for()
        button('Payroll overview').click()
        page.get_by_label('Payroll month').fill('2025-02')
        button('Calculate').click()
        button('Adjust').click()
        button('Add bonus').click()
        page.get_by_label('Amount', exact=True).fill('12.34')
        page.get_by_label('Reason / reference').fill('Approved award')
        assert button('Finalize').is_disabled()
        button('Recalculate with adjustments').click()
        page.get_by_text('RM 3,012.34', exact=True).first.wait_for()
        page.on('dialog', lambda dialog: dialog.accept())
        button('Finalize').click()
        page.get_by_text('Salary finalized. Payment has not been recorded.').wait_for()
        button('Mark as Paid').click()
        page.get_by_label('Payment method').select_option('bank_transfer')
        page.get_by_label('Payment date').fill('2025-03-02')
        page.get_by_label('Reference (optional)').fill('QA-FEB')
        button('Confirm payment record').click()
        page.get_by_text('Payment recorded. No money was transferred.').wait_for()
        assert not button('Mark as Paid').count()
        button('Payment history').click()
        page.get_by_text('Bank transfer · EXT-1').wait_for()
        with page.expect_popup() as popup:
            button('Print / Save payslip').click()
        slip = popup.value
        assert 'RM 3,012.34' in slip.locator('body').inner_text()
        slip.close()
        button('Payroll overview').click()
        page.reload()
        page.get_by_label('Payroll month').fill('2025-02')
        page.locator('td',has_text='2025-03-02').wait_for()
        button('View details').click()
        page.get_by_text('Bank transfer · QA-FEB').wait_for()
        assert not button('Mark as Paid').count()
        button('Salary advances').click()
        page.get_by_label('Advance amount (RM)').fill('100.00')
        page.get_by_label('First deduction').fill('2025-09')
        page.get_by_label('Monthly installments').fill('4')
        page.get_by_label('Advance reference').fill('QA-ADV')
        button('Record advance').click()
        page.get_by_text('Advance recorded.',exact=False).wait_for()
        button('Salary advances').click()
        page.get_by_text('QA-ADV',exact=False).click()
        page.get_by_text('2025-09 · RM 25.00 · Pending payment').wait_for()
        print('Browser: external payment, persistent history, payslip and scheduled advance passed')
        page.clock.set_fixed_time(datetime.datetime(2025,4,22,12,tzinfo=datetime.timezone.utc))
        page.goto(config['url'] + '/attendance/summary')
        button('Contract balances').click()
        page.get_by_text('0 / 2 days', exact=True).wait_for()
        with page.expect_download() as report:
            button('Export Report').click()
        contents = report.value.path().read_text()
        assert '"29","27","0","1","1","93"' in contents, contents
        # A failed next-month request must never export last month's data.
        page.route('**/api/attendance/summary?**', lambda route: route.fulfill(
            status=503, content_type='application/json', body='{"message":"Test outage"}'))
        with page.expect_response(lambda r: '/api/attendance/summary?' in r.url and r.status == 503):
            button('Next month').click()
        page.get_by_text('May 2025', exact=True).wait_for()
        assert button('Export Report').is_disabled(), 'Outdated attendance CSV still downloadable'
        page.get_by_text('Attendance data unavailable for May 2025.', exact=True).wait_for()
        # Delay a genuinely successful April response until after May has loaded.
        pattern = '**/api/attendance/summary?**'
        page.unroute(pattern)
        held = []
        def delay_april(route):
            if 'month=4' in route.request.url:
                held.append((route,route.fetch()))
            else:
                route.continue_()
        page.route(pattern,delay_april)
        button('Previous month').click()
        expect(page.get_by_text('April 2025',exact=True).first).to_be_visible()
        # Use a separate event-loop turn to ensure the April request was intercepted.
        for _ in range(50):
            if held: break
            page.wait_for_timeout(100)
        assert held, 'April request not intercepted'
        with page.expect_response(lambda r: '/api/attendance/summary?' in r.url and 'month=5' in r.url):
            button('Next month').click()
        expect(button('Export Report')).to_be_enabled()
        with page.expect_download() as may_before:
            button('Export Report').click()
        before_csv = may_before.value.path().read_text()
        for route,response in held:
            route.fulfill(response=response)
        page.wait_for_timeout(350)
        expect(page.get_by_text('May 2025',exact=True).first).to_be_visible()
        with page.expect_download() as may_after:
            button('Export Report').click()
        assert may_after.value.path().read_text() == before_csv, 'Older response replaced selected-month export'
        assert '"29","27","0","1","1","93"' not in before_csv
        page.unroute(pattern)
        print('Browser: delayed successful April response did not replace May export')

        page.goto(config['url'] + '/payroll/commission-masters')
        page.get_by_text('Configure commissions in Services', exact=True).wait_for()
        print('Browser: adjusted February finalization, April attendance CSV and balances, commission notice')
        print('Browser: finalized details, CSV totals, incomplete month blocked and draft saved')
    except Exception:
        print(page.url, page.locator('body').inner_text()[-1100:])
        raise
    finally:
        browser.close()
