import argparse
from getpass import getpass

from argon2 import PasswordHasher
from pydantic import TypeAdapter
from sqlalchemy import select

from .db import Device, Farm, Membership, Organization, Session, User, Zone
from .protocol import DeviceId


def main():
    parser = argparse.ArgumentParser(prog="python -m app.operator")
    commands = parser.add_subparsers(dest="command", required=True)
    bootstrap = commands.add_parser("bootstrap")
    bootstrap.add_argument("organization")
    bootstrap.add_argument("email")
    bootstrap.add_argument("--demo", action="store_true")
    device = commands.add_parser("device")
    device.add_argument("zone_id")
    device.add_argument("device_id")
    credentials = commands.add_parser("credentials", help="create or rotate a device's broker account and print the password once")
    credentials.add_argument("device_id")
    worker = commands.add_parser("worker", help="create the ingest worker's broker account and print its password once")
    args = parser.parse_args()

    if args.command in ("credentials", "worker"):
        from . import broker
        if not broker.configured():
            parser.error("Set MQTT_ADMIN_HOST, MQTT_ADMIN_USERNAME, MQTT_ADMIN_PASSWORD and MQTT_CA_FILE")
        password = broker.new_password()
        if args.command == "worker":
            broker.ensure_worker(password)
            print(password)
            return
        with Session() as db:
            device = db.get(Device, TypeAdapter(DeviceId).validate_python(args.device_id))
            if device is None or not device.active:
                parser.error("Unknown or inactive device")
        broker.issue_device_credentials(device.id, password)
        print(password)
        return

    with Session.begin() as db:
        if args.command == "device":
            device_id = TypeAdapter(DeviceId).validate_python(args.device_id)
            if device_id == "ingest-worker" or not db.get(Zone, args.zone_id):
                parser.error("Reserved device identifier or unknown zone")
            if db.get(Device, device_id):
                parser.error("Device identifier already exists")
            db.add(Device(id=device_id, zone_id=args.zone_id))
        else:
            email = args.email.strip().lower()
            if not 3 <= len(email) <= 254 or "@" not in email:
                parser.error("Enter a valid email")
            if not 1 <= len(args.organization.strip()) <= 120:
                parser.error("Enter an organization name up to 120 characters")
            user = db.scalar(select(User).where(User.email == email))
            if user is None:
                password = getpass("New account password: ")
                if not 12 <= len(password) <= 256 or password != getpass("Confirm password: "):
                    parser.error("Use a matching password of 12 to 256 characters")
                user = User(email=email, password_hash=PasswordHasher().hash(password))
                db.add(user)
            org = Organization(name=args.organization.strip(), demo=args.demo)
            db.add(org)
            db.flush()
            db.add(Membership(user_id=user.id, org_id=org.id, role="admin"))
            print(f"Created organization {org.id}")


if __name__ == "__main__":
    main()
