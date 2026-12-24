import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  Observable,
  catchError,
  concat,
  defer,
  distinctUntilChanged,
  endWith,
  exhaustMap,
  filter,
  map,
  of,
  switchMap,
  takeUntil,
  takeWhile,
  throwError,
  timer,
} from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { describeHttpError } from '../../../core/api/problem-details';
import { containsPassword, signFirmware } from './firmware-signature';
import { FirmwareProgress, FirmwareRelease, FirmwareUpdateRequest, RobotFirmware } from './firmware.models';

/** Size of one app partition on the Core2. */
const MAX_BYTES = 0x640000;
const FIRST_CHECK_MS = 5000;
const CHECK_EVERY_MS = 3000;
// The M5Stack itself goes back to the previous version after 3 minutes.
const GIVE_UP_MS = 240000;

const failed = (error: string): FirmwareProgress => ({ step: 'failed', error });
const isFinal = (progress: FirmwareProgress): boolean => progress.step === 'done' || progress.step === 'failed';

/** Sends a new version to the M5Stack and follows it until the M5Stack approves it or goes back. */
@Injectable({ providedIn: 'root' })
export class FirmwareUpdater {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(API_BASE_URL)}/api/v1/robots`;

  update({ robotId, file, password }: FirmwareUpdateRequest): Observable<FirmwareProgress> {
    if (file.size > MAX_BYTES) {
      return of(failed('This file is too big for the M5Stack. Choose the file firmware.bin.'));
    }

    const url = `${this.baseUrl}/${robotId}/firmware`;
    return defer(() => file.arrayBuffer()).pipe(
      map((buffer) => new Uint8Array(buffer)),
      switchMap((image) =>
        containsPassword(image, password)
          ? this.send(url, image, password)
          : of(
              failed('This file was not built with this update password. Check the password, or build the file again.'),
            ),
      ),
      catchError((error: unknown) => of(failed(describeHttpError(error)))),
    );
  }

  getRelease(robotId: string): Observable<FirmwareRelease> {
    return this.http.get<FirmwareRelease>(`${this.baseUrl}/${robotId}/firmware/release`);
  }

  /** Lets the server send its newest version, and follows the update like one from a file. */
  installRelease(robotId: string): Observable<FirmwareProgress> {
    const url = `${this.baseUrl}/${robotId}/firmware`;
    const sent = this.http.get<RobotFirmware>(url).pipe(
      switchMap((before) =>
        this.http.post<void>(`${url}/release`, null).pipe(
          // Status 0: the phone lost the server, for example because it was locked. The server goes on sending.
          catchError((error: unknown) =>
            error instanceof HttpErrorResponse && error.status === 0 ? of(undefined) : throwError(() => error),
          ),
          switchMap(() => concat(of<FirmwareProgress>({ step: 'restarting' }), this.follow(url, before.partition))),
        ),
      ),
    );
    return concat(of<FirmwareProgress>({ step: 'sending' }), sent).pipe(
      catchError((error: unknown) => of(failed(describeHttpError(error)))),
    );
  }

  private send(url: string, image: Uint8Array<ArrayBuffer>, password: string): Observable<FirmwareProgress> {
    const sent = this.http.get<RobotFirmware>(url).pipe(
      switchMap((before) =>
        defer(() => signFirmware(image, password, before.nonce)).pipe(
          switchMap(({ sha256, auth }) =>
            this.http.post<void>(url, new Blob([image], { type: 'application/octet-stream' }), {
              headers: { 'Content-Type': 'application/octet-stream', 'X-Sha256': sha256, 'X-Auth': auth },
            }),
          ),
          switchMap(() => concat(of<FirmwareProgress>({ step: 'restarting' }), this.follow(url, before.partition))),
        ),
      ),
    );
    return concat(of<FirmwareProgress>({ step: 'sending' }), sent);
  }

  private follow(url: string, previousPartition: string): Observable<FirmwareProgress> {
    return timer(FIRST_CHECK_MS, CHECK_EVERY_MS).pipe(
      // No answer is normal while the M5Stack restarts.
      exhaustMap(() => this.http.get<RobotFirmware>(url).pipe(catchError(() => of(null)))),
      filter((now) => now !== null),
      map((now): FirmwareProgress => {
        if (now.partition === previousPartition) {
          return failed('The new version did not work. The M5Stack went back to the previous version.');
        }
        return { step: now.confirmed ? 'done' : 'trial' };
      }),
      distinctUntilChanged((a, b) => a.step === b.step),
      takeUntil(timer(GIVE_UP_MS)),
      endWith(failed('The M5Stack did not report back. Check its screen, or restart it to get the previous version.')),
      takeWhile((progress) => !isFinal(progress), true),
    );
  }
}
