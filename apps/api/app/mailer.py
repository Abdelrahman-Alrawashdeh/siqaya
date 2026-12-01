"""Outbound email through any SMTP server. Disabled unless SMTP_HOST and SMTP_FROM are set.

Messages are sent from a background task so a slow mail server never delays (or reveals anything about) a request.
Bodies are bilingual (English then Arabic) because the recipient's language preference is not stored.
Links and tokens are never logged.
"""
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage

logger = logging.getLogger("siqaya.mail")


def configured():
    return bool(os.environ.get("SMTP_HOST") and os.environ.get("SMTP_FROM") and public_url())


def public_url():
    """Where people open the workspace. Used to build the links in messages."""
    return (os.environ.get("SIQAYA_PUBLIC_URL") or os.environ.get("SIQAYA_WEB_ORIGIN") or "").rstrip("/")


def send(to: str, subject: str, body: str):
    host, port = os.environ["SMTP_HOST"], int(os.environ.get("SMTP_PORT", "587"))
    security = os.environ.get("SMTP_SECURITY", "starttls").lower()
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = os.environ["SMTP_FROM"], to, subject
    message.set_content(body)
    context = ssl.create_default_context()
    try:
        client = smtplib.SMTP_SSL(host, port, timeout=15, context=context) if security == "ssl" else smtplib.SMTP(host, port, timeout=15)
        with client:
            if security == "starttls":
                client.starttls(context=context)
            if os.environ.get("SMTP_USERNAME"):
                client.login(os.environ["SMTP_USERNAME"], os.environ.get("SMTP_PASSWORD", ""))
            client.send_message(message)
    except (OSError, smtplib.SMTPException) as failure:
        logger.warning("Email to %s could not be sent: %s", to.split("@")[-1], type(failure).__name__)


FOOTER = "\n\n— SIQAYA / سقاية\nIntelligence in Every Drop. / ذكاء في كل قطرة."


def invitation(organization: str, link: str):
    return (f"You are invited to {organization} on SIQAYA / دعوة للانضمام إلى {organization} في سقاية",
            f"You have been invited to join {organization} on SIQAYA.\n\nOpen this link to set up your access. It works once and expires in 48 hours:\n{link}\n\n"
            f"تمت دعوتك للانضمام إلى {organization} في سقاية.\n\nافتح هذا الرابط لإعداد وصولك. يعمل مرة واحدة وتنتهي صلاحيته بعد 48 ساعة:\n{link}" + FOOTER)


def password_reset(link: str):
    return ("Reset your SIQAYA password / إعادة تعيين كلمة مرور سقاية",
            f"A password reset was requested for your SIQAYA account.\n\nOpen this link to choose a new password. It works once and expires in one hour:\n{link}\n\n"
            "If you did not ask for this, ignore this message: your password has not changed.\n\n"
            f"طُلبت إعادة تعيين كلمة مرور حسابك في سقاية.\n\nافتح هذا الرابط لاختيار كلمة مرور جديدة. يعمل مرة واحدة وتنتهي صلاحيته بعد ساعة:\n{link}\n\n"
            "إن لم تطلب ذلك فتجاهل هذه الرسالة: لم تتغير كلمة مرورك." + FOOTER)
