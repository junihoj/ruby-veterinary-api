import { buildAppConfig, EnvVariables } from '../../../../config/config.types';
import { TEMPLATE_IDS } from '../../templates/contexts';
import { fixtureFor } from '../../templates/fixtures';
import { TemplateRenderer } from './template-renderer';

function renderer(): TemplateRenderer {
  const env = new EnvVariables();
  env.CLINIC_NAME = 'Ruby Veterinary Clinic';
  env.CLINIC_ADDRESS = '1 Ruby Lane, London, GB';
  env.CLINIC_EMAIL = 'hello@example.com';
  env.CLINIC_TIMEZONE = 'Europe/London';
  const instance = new TemplateRenderer(buildAppConfig(env));
  instance.onModuleInit();
  return instance;
}

describe('TemplateRenderer', () => {
  const templates = renderer();

  describe.each(TEMPLATE_IDS)('%s', (id) => {
    it('matches its subject, HTML, and text snapshot', () => {
      expect(templates.render(id, fixtureFor(id))).toMatchSnapshot();
    });
  });

  it('renders strictly and escapes HTML by default', () => {
    expect(
      templates.renderInline('Hello {{name}}', { name: '<b>Mabel</b>' }),
    ).toBe('Hello &lt;b&gt;Mabel&lt;/b&gt;');
    expect(() => templates.renderInline('{{missing}}', {})).toThrow(/missing/);
  });

  it('exposes date, money, URL, and clinic helpers', () => {
    expect(
      templates.renderInline('{{formatMoney amount currency}}', {
        amount: 42.5,
        currency: 'GBP',
      }),
    ).toContain('42.50');
    expect(
      templates.renderInline('{{url path}}', { path: '/account/orders' }),
    ).toBe('http://localhost:3000/account/orders');
    expect(templates.renderInline('{{clinic "name"}}', {})).toBe(
      'Ruby Veterinary Clinic',
    );
  });

  it('uses the layout and partials and inlines CSS', () => {
    const email = templates.render(
      'appointment-request-received',
      fixtureFor('appointment-request-received'),
    );
    expect(email.html).toContain('Ruby Veterinary Clinic');
    expect(email.html).toContain('Contact us');
    expect(email.html).toContain('style="margin: 0;');
    expect(email.html).toContain('@media only screen');
    expect(email.html).toContain(
      'href="https://ruby-veterinary.com" style="color: #5b2d2d;',
    );
    expect(email.text).toContain('Appointment request received');
  });

  it('adds RFC 8058 headers to newsletter mail only', () => {
    const newsletter = templates.render(
      'newsletter-welcome',
      fixtureFor('newsletter-welcome'),
    );
    expect(newsletter.headers['List-Unsubscribe']).toMatch(
      /^<http.*unsubscribe.*>$/,
    );
    expect(newsletter.headers['List-Unsubscribe-Post']).toBe(
      'List-Unsubscribe=One-Click',
    );
    expect(
      templates.render(
        'appointment-request-received',
        fixtureFor('appointment-request-received'),
      ).headers,
    ).toEqual({});
  });

  it('fails clearly when required context is missing', () => {
    const context = { ...fixtureFor('appointment-request-received') };
    delete (context as { headline?: string }).headline;
    expect(() =>
      templates.render('appointment-request-received', context),
    ).toThrow(/requires a non-empty headline/);
  });

  it('strips CR/LF from rendered subject headers', () => {
    const email = templates.render('appointment-request-received', {
      ...fixtureFor('appointment-request-received'),
      subjectLine: 'Hello\r\nBcc: attacker@example.com',
    });
    expect(email.subject).toBe('Hello Bcc: attacker@example.com');
    expect(email.subject).not.toMatch(/[\r\n]/);
  });
});
