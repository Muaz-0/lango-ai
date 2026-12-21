"""Prints a new key for LANGO_TOKEN_KEY, which encrypts stored calendar tokens. Put it in .env; never share it.
Changing it later makes stored connections unreadable, so people would have to connect their calendar again."""
from cryptography.fernet import Fernet

print(Fernet.generate_key().decode())
