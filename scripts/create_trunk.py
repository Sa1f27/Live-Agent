"""Registers a phone carrier with LiveKit as an outbound SIP trunk and prints the id for SIP_TRUNK_ID.

Any carrier with SIP trunking works (Twilio, Telnyx, Plivo, ...). It gives you the four values:

    uv run python -m scripts.create_trunk --address example.pstn.twilio.com --number +4915123456789 --username me

The password is asked for, so it stays out of the shell history. Running it again returns the existing trunk.
"""

import argparse
import asyncio
import getpass
import os

from livekit import api

from live_agent.config import settings

NAME = "live-agent-outbound"


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--address", required=True, help="the carrier's SIP host, with :port if it isn't 5060")
    parser.add_argument("--number", required=True, help="the caller ID the carrier gave you, like +4915123456789")
    parser.add_argument("--username", help="leave out if the carrier authenticates by IP address")
    args = parser.parse_args()

    cfg = settings()
    async with api.LiveKitAPI(
        cfg.livekit_url.replace("ws", "http", 1), cfg.livekit_api_key, cfg.livekit_api_secret.get_secret_value()
    ) as lk:
        for trunk in (await lk.sip.list_outbound_trunk(api.ListSIPOutboundTrunkRequest())).items:
            if trunk.name == NAME and trunk.address == args.address and args.number in trunk.numbers:
                print(f"SIP_TRUNK_ID={trunk.sip_trunk_id}")
                return
        password = ""
        if args.username:
            password = os.getenv("SIP_PASSWORD") or getpass.getpass("SIP password: ")
        trunk = await lk.sip.create_outbound_trunk(
            api.CreateSIPOutboundTrunkRequest(
                trunk=api.SIPOutboundTrunkInfo(
                    name=NAME,
                    address=args.address,
                    numbers=[args.number],
                    auth_username=args.username or "",
                    auth_password=password,
                )
            )
        )
        print(f"SIP_TRUNK_ID={trunk.sip_trunk_id}")


if __name__ == "__main__":
    asyncio.run(main())
