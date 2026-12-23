"""Optional offline execution of the recorded ELF with solders 0.29.0."""
from hashlib import sha256
from importlib.metadata import version
from pathlib import Path
import sys

from solders.instruction import Instruction
from solders.keypair import Keypair
from solders.litesvm import LiteSVM
from solders.message import Message
from solders.pubkey import Pubkey
from solders.transaction import VersionedTransaction
from solders.transaction_metadata import FailedTransactionMetadata

if version("solders") != "0.29.0":
    sys.exit("Use solders==0.29.0")
elf = Path(sys.argv[1]).read_bytes()
if sha256(elf).hexdigest() != "895197ae2eb0d3d51cb827701f77b0b2be09f22460ecbd73505c9712367c85c2":
    sys.exit("Unexpected ELF digest")

vm = LiteSVM()
program = Pubkey.new_unique()
payer = Keypair()
vm.airdrop(payer.pubkey(), 1_000_000_000)
vm.add_program(program, elf)
ix = Instruction(program, b"", [])
message = Message.new_with_blockhash([ix], payer.pubkey(), vm.latest_blockhash())
result = vm.send_transaction(VersionedTransaction(message, [payer]))
if isinstance(result, FailedTransactionMetadata):
    sys.exit(str(result.err()))
print("Fixed vector passed in LiteSVM.", result.compute_units_consumed(), "compute units.")
