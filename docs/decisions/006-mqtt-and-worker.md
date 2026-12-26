# 006: Mosquitto (MQTT) and a separate worker for vehicle messages

**Problem.** Many vehicles send small messages all the time, over mobile networks that come and go. A slow moment in our database must not lose them.

**Choice.** Vehicles publish to Mosquitto, a small message broker that speaks MQTT, a common protocol for devices. Our `worker` subscribes to all of them. It checks each message, collects them for one second, and saves the batch in one go.

- **Restart:** Mosquitto keeps messages for the worker while it is away.
- **Database away:** the worker keeps its batch and tries again, with growing pauses.
- **Twice or late:** a reading is unique by vehicle and time, and a late one never replaces a newer state.
- **Which company?** The message only names its tracker. The registered vehicle decides the company, never the message.

**Alternative.** Vehicles could call our API over HTTP. That is simpler, but needs more data per message and gives no way to send commands back, which we need in step 4. Kafka handles far more messages, but is much more to run.

**Cost.** One more service. Only one worker may run, because two would share the same name in Mosquitto. If Mosquitto itself restarts, messages it was holding are lost.

**Tested.** With the database stopped for 12 seconds and the worker restarted, no reading was missing.
