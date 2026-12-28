"""Read-only browser/PDF checks against the runner's paid daily and hourly fixtures."""
import json
import shutil
import subprocess
import sys
from playwright.sync_api import sync_playwright, expect

config = json.load(sys.stdin)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=config['browser'], args=['--no-sandbox'])
    try:
        page = browser.new_page(timezone_id='Asia/Kolkata')
        page.set_default_timeout(15000)
        session = {'state': {'isAuthenticated': True, 'user': {
            'id': 1, 'name': 'Test', 'role': 'super_admin',
            'permissions': ['*'], 'token': config['token']}}, 'version': 0}
        page.add_init_script("localStorage.setItem('glowy-auth', JSON.stringify(" + json.dumps(session) + "))")
        for basis in ('daily', 'hourly'):
            name = 'QA ' + basis + ' Completed'
            code = 'QA-COMPLETE-' + basis.upper()
            page.goto(config['url'] + '/payroll')
            page.get_by_label('Payroll month').fill('2025-09')
            row = page.get_by_role('row').filter(has_text=code)
            expect(row).to_have_count(1)
            cells = row.get_by_role('cell')
            for index, amount in [(2, 'RM 200.00'), (3, 'RM 50.00'), (4, 'RM 150.00')]:
                expect(cells.nth(index)).to_have_text(amount)
            expect(cells.nth(5)).to_contain_text('Paid')
            expect(cells.nth(5)).to_contain_text('2025-10-01')
            row.get_by_role('button', name='View details').click()
            expect(page.get_by_role('heading', name=name, exact=True)).to_be_visible()
            expect(page.get_by_role('button', name='Mark as Paid', exact=True)).to_have_count(0)
            page.get_by_role('button', name='Payment history', exact=True).click()
            reference = 'Other · QA-' + basis + '-NO-TRANSFER'
            expect(page.get_by_text(reference, exact=True)).to_have_count(2)  # banner + exactly one history row
            with page.expect_popup() as popup:
                page.get_by_role('button', name='Print / Save payslip', exact=True).click()
            slip = popup.value
            expect(slip).to_have_title('Payslip ' + code + ' 2025-09')
            expect(slip.get_by_role('heading', name='Payslip · 2025-09')).to_be_visible()
            expect(slip.get_by_text(name + ' · ' + code + ' · Outlet 1', exact=True)).to_be_visible()
            headings = ['Earnings · RM 200.00', 'Deductions · RM 50.00', 'Net salary · RM 150.00']
            for heading in headings:
                expect(slip.get_by_role('heading', name=heading, exact=True)).to_be_visible()
            expect(slip.get_by_text('Paid on 2025-10-01 · Other', exact=True)).to_be_visible()
            pdf = slip.pdf(format='A4', print_background=True)
            assert pdf.startswith(b'%PDF-')
            # Optional text extraction verifies the actual PDF when the standard utility is installed.
            if shutil.which('pdftotext'):
                extracted = subprocess.run(['pdftotext', '-', '-'], input=pdf,
                                           capture_output=True, check=True).stdout.decode('utf-8')
                normalized = ' '.join(extracted.split())
                for expected in [name, code, *headings, 'Paid on 2025-10-01 · Other']:
                    assert expected in normalized, (expected, normalized)
                print('PDF text verified: ' + basis)
            slip.close()
            print('Browser: ' + basis + ' completed payroll: persisted paid row, exact history, employee/period and payslip gross RM200, deduction RM50, net RM150')
    finally:
        browser.close()
