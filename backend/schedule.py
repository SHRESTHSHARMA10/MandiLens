"""Check the immutable archive each minute. Reconcile only unseen captures."""
import time
import logging
from .importer import run_import


def serve():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s UTC %(message)s")
    logging.info("Waiting for next minute boundary")
    while True:
        time.sleep(60 - time.time() % 60)
        try:
            result = run_import(only_new=True)
            if result != {"pending": 0}:
                logging.info("Import complete %s", result)
        except Exception:
            logging.exception("Import failed, retry in 15 minutes")
            time.sleep(14 * 60)


if __name__ == "__main__":
    serve()
