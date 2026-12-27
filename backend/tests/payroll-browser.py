"""Optional Chromium check. The isolated API runner supplies a synthetic admin session via stdin."""
import datetime
import json
import sys
from playwright.sync_api import sync_playwright

config = json.load(sys.stdin)
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=config['browser'], args=['--no-sandbox'])
    page = browser.new_page()
    page.set_default_timeout(15000)
    page.on('pageerror', lambda error: print('Page error', error))
    session = {'state': {'isAuthenticated': True, 'user': {'id': 1, 'name': 'Test', 'role': 'admin',
               'permissions': ['*'], 'token': config['token']}}, 'version': 0}
    page.add_init_script("localStorage.setItem('glowy-auth', JSON.stringify(" + json.dumps(session) + "))")
    def button(name):
        return page.get_by_role('button', name=name, exact=True)
    try:
        page.goto(config['url'] + '/payroll')
        page.get_by_label('Payroll month').fill('2025-04')
        page.locator('td', has_text='RM 2,888.99').wait_for()
        with page.expect_download() as download:
            button('Export summary').click()
        csv = download.value.path().read_text()
        assert '"3009.00","120.01","2888.99"' in csv, csv
        button('View details').click()
        button('Payroll overview').wait_for()
        assert 'RM 2,888.99' in page.locator('body').inner_text()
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
        page.goto(config['url'] + '/payroll/commission-masters')
        page.get_by_text('Preview only', exact=True).wait_for()
        print('Browser: adjusted February finalization, April attendance CSV and balances, commission notice')
        print('Browser: finalized details, CSV totals, incomplete month blocked and draft saved')
    except Exception:
        print(page.url, page.locator('body').inner_text()[-1100:])
        raise
    finally:
        browser.close()
