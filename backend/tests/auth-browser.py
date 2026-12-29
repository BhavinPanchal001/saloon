"""Browser verification using a disposable SQL account and a synthetic authenticator code."""
import json
import sys
from playwright.sync_api import sync_playwright, expect

config = json.load(sys.stdin)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=config['browser'], args=['--no-sandbox'])
    page = browser.new_page()
    page.set_default_timeout(15000)
    try:
        page.goto(config['url'] + '/register')
        expect(page.get_by_text('Request account access', exact=True)).to_be_visible()
        page.goto(config['url'] + '/forgot-password')
        expect(page.get_by_text('Self-service password recovery is not available.', exact=False)).to_be_visible()
        page.goto(config['url'] + '/verify-otp')
        page.wait_for_url('**/login')
        page.get_by_label('Email address').fill(config['email'])
        page.get_by_label('Password', exact=True).fill(config['password'])
        page.get_by_role('button', name='Sign in', exact=True).click()
        page.wait_for_url('**/verify-otp')
        expect(page.get_by_text('Verify your identity', exact=True)).to_be_visible()
        persisted = page.evaluate("JSON.parse(localStorage.getItem('glowy-auth') || '{}').state")
        assert not persisted.get('pendingChallenge') and not persisted.get('pendingEmail')
        assert not persisted.get('isAuthenticated')
        for i, digit in enumerate(config['otp'], 1):
            page.get_by_label(f'Verification digit {i}', exact=True).fill(digit)
        page.get_by_role('button', name='Verify & Continue').click()
        page.wait_for_url('**/dashboard')
        stored = page.evaluate("JSON.parse(localStorage.getItem('glowy-auth')).state")
        assert stored['isAuthenticated'] and stored['user']['token']
        assert stored['user']['role'] == 'manager'
        assert 'pendingChallenge' not in stored and 'totp_secret' not in stored['user']
        print('Browser: password-first authenticator verification, direct-route rejection and non-persistent challenge passed')
    finally:
        browser.close()
